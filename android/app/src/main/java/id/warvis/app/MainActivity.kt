package id.warvis.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.speech.RecognizerIntent
import android.util.Base64
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.MimeTypeMap
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var progressBar: ProgressBar
    private lateinit var offlineView: LinearLayout
    private lateinit var retryButton: Button

    private val appUrl: String = BuildConfig.APP_URL
    private val appHost: String by lazy { Uri.parse(appUrl).host.orEmpty().lowercase() }

    private var hasMainFrameError = false
    private var lastBackPressMs = 0L

    private var pendingPermissionRequest: PermissionRequest? = null
    private var pendingFileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingFileChooserParams: WebChromeClient.FileChooserParams? = null
    private var cameraImageUri: Uri? = null

    private val voiceLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val spoken = if (result.resultCode == Activity.RESULT_OK) {
            result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.trim().orEmpty()
        } else {
            ""
        }
        val js = if (spoken.isNotEmpty()) {
            "window.dispatchEvent(new CustomEvent('warvis-native-voice', { detail: { transcript: ${JSONObject.quote(spoken)} } }));"
        } else {
            "window.dispatchEvent(new CustomEvent('warvis-native-voice-end'));"
        }
        webView.evaluateJavascript(js, null)
    }

    private val cameraForFileLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val callback = pendingFileCallback ?: return@registerForActivityResult
        val params = pendingFileChooserParams
        pendingFileChooserParams = null
        launchFileChooserIntent(callback, params, includeCamera = granted)
    }

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val req = pendingPermissionRequest ?: return@registerForActivityResult
        pendingPermissionRequest = null
        val grantedResources = mutableListOf<String>()
        for (resource in req.resources) {
            when (resource) {
                PermissionRequest.RESOURCE_VIDEO_CAPTURE -> {
                    val ok = results[Manifest.permission.CAMERA] == true ||
                        hasPermission(Manifest.permission.CAMERA)
                    if (ok) grantedResources.add(resource)
                }
                PermissionRequest.RESOURCE_AUDIO_CAPTURE -> {
                    val ok = results[Manifest.permission.RECORD_AUDIO] == true ||
                        hasPermission(Manifest.permission.RECORD_AUDIO)
                    if (ok) grantedResources.add(resource)
                }
            }
        }
        if (grantedResources.isNotEmpty()) {
            req.grant(grantedResources.toTypedArray())
        } else {
            req.deny()
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = pendingFileCallback ?: return@registerForActivityResult
        pendingFileCallback = null
        val uris = mutableListOf<Uri>()
        if (result.resultCode == Activity.RESULT_OK) {
            val data = result.data
            when {
                data?.clipData != null -> {
                    val clip = data.clipData!!
                    for (i in 0 until clip.itemCount) {
                        clip.getItemAt(i).uri?.let { uris.add(it) }
                    }
                }
                data?.data != null -> uris.add(data.data!!)
                cameraImageUri != null -> uris.add(cameraImageUri!!)
            }
        }
        cameraImageUri = null
        callback.onReceiveValue(if (uris.isNotEmpty()) uris.toTypedArray() else null)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContentView(R.layout.activity_main)

        rootContainer = findViewById(R.id.rootContainer)
        webView = findViewById(R.id.webView)
        progressBar = findViewById(R.id.progressBar)
        offlineView = findViewById(R.id.offlineView)
        retryButton = findViewById(R.id.retryButton)

        WindowInsetsControllerCompat(window, rootContainer).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }

        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true)
        }

        configureCookies()
        configureWebView()
        setupBackNavigation()

        retryButton.setOnClickListener {
            hasMainFrameError = false
            offlineView.visibility = View.GONE
            webView.visibility = View.VISIBLE
            val target = webView.url?.takeIf { it.startsWith("https://") } ?: appUrl
            webView.loadUrl(target)
        }

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            webView.clearCache(true)
            webView.loadUrl(appUrl)
        }
    }

    private fun configureCookies() {
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(webView, true)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            setSupportMultipleWindows(false)
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString = "$userAgentString WarvisAndroid/1.0"
        }

        webView.addJavascriptInterface(DownloadBridge(), "WarvisAndroid")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase().orEmpty()
                val host = uri.host?.lowercase().orEmpty()
                if ((scheme == "https" || scheme == "http") && host == appHost) {
                    return false
                }
                if (scheme == "mailto" || scheme == "tel" || scheme == "whatsapp" || scheme == "https" || scheme == "http") {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (_: Exception) {
                        Toast.makeText(
                            this@MainActivity,
                            "Tidak ada aplikasi untuk membuka tautan ini.",
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                    return true
                }
                return false
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                hasMainFrameError = false
                progressBar.visibility = View.VISIBLE
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                progressBar.visibility = View.GONE
                if (!hasMainFrameError) {
                    offlineView.visibility = View.GONE
                    webView.visibility = View.VISIBLE
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true) {
                    hasMainFrameError = true
                    progressBar.visibility = View.GONE
                    webView.visibility = View.GONE
                    offlineView.visibility = View.VISIBLE
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                progressBar.progress = newProgress
                progressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
            }

            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val neededAndroidPerms = mutableListOf<String>()
                    val alreadyGranted = mutableListOf<String>()

                    for (resource in request.resources) {
                        when (resource) {
                            PermissionRequest.RESOURCE_VIDEO_CAPTURE -> {
                                if (hasPermission(Manifest.permission.CAMERA)) {
                                    alreadyGranted.add(resource)
                                } else {
                                    neededAndroidPerms.add(Manifest.permission.CAMERA)
                                }
                            }
                            PermissionRequest.RESOURCE_AUDIO_CAPTURE -> {
                                if (hasPermission(Manifest.permission.RECORD_AUDIO)) {
                                    alreadyGranted.add(resource)
                                } else {
                                    neededAndroidPerms.add(Manifest.permission.RECORD_AUDIO)
                                }
                            }
                        }
                    }

                    if (neededAndroidPerms.isNotEmpty()) {
                        pendingPermissionRequest?.deny()
                        pendingPermissionRequest = request
                        permissionLauncher.launch(neededAndroidPerms.distinct().toTypedArray())
                    } else if (alreadyGranted.isNotEmpty()) {
                        request.grant(alreadyGranted.toTypedArray())
                    } else {
                        request.deny()
                    }
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                pendingFileCallback?.onReceiveValue(null)
                pendingFileCallback = filePathCallback

                val acceptTypes = fileChooserParams?.acceptTypes
                    ?.map { it.trim() }
                    ?.filter { it.isNotEmpty() }
                    .orEmpty()
                val wantsImage = acceptTypes.isEmpty() ||
                    acceptTypes.any { it.startsWith("image/") || it.equals("image/*", true) } ||
                    fileChooserParams?.isCaptureEnabled == true

                if (wantsImage && !hasPermission(Manifest.permission.CAMERA)) {
                    pendingFileChooserParams = fileChooserParams
                    cameraForFileLauncher.launch(Manifest.permission.CAMERA)
                    return true
                }

                return launchFileChooserIntent(filePathCallback, fileChooserParams, includeCamera = wantsImage)
            }
        }

        webView.setDownloadListener { url, userAgent, contentDisposition, mimetype, _ ->
            if (url.startsWith("blob:")) {
                val currentHost = webView.url?.let { Uri.parse(it).host?.lowercase() }.orEmpty()
                if (currentHost != appHost) return@setDownloadListener
                val fallbackName = guessDownloadFilename(url, contentDisposition, mimetype)
                val safeMime = mimetype.orEmpty().ifBlank { "application/octet-stream" }
                val js = """
                    (async function() {
                        try {
                            const res = await fetch(${JSONObject.quote(url)});
                            const blob = await res.blob();
                            const reader = new FileReader();
                            reader.onloadend = function() {
                                if (window.WarvisAndroid && typeof reader.result === 'string') {
                                    window.WarvisAndroid.saveBase64File(
                                        reader.result,
                                        ${JSONObject.quote(fallbackName)},
                                        ${JSONObject.quote(safeMime)}
                                    );
                                }
                            };
                            reader.readAsDataURL(blob);
                        } catch (e) {
                            if (window.WarvisAndroid) {
                                window.WarvisAndroid.notifyError('Gagal mengunduh file.');
                            }
                        }
                    })();
                """.trimIndent()
                webView.evaluateJavascript(js, null)
                return@setDownloadListener
            }

            if (url.startsWith("https://")) {
                try {
                    val fileName = guessDownloadFilename(url, contentDisposition, mimetype)
                    val request = DownloadManager.Request(Uri.parse(url)).apply {
                        setMimeType(mimetype)
                        addRequestHeader("User-Agent", userAgent)
                        CookieManager.getInstance().getCookie(url)?.let { cookie ->
                            addRequestHeader("Cookie", cookie)
                        }
                        setTitle(fileName)
                        setDescription("Mengunduh dari WARVIS...")
                        setNotificationVisibility(
                            DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
                        )
                        setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
                    }
                    val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                    dm.enqueue(request)
                    Toast.makeText(this, "Mengunduh $fileName...", Toast.LENGTH_SHORT).show()
                } catch (_: Exception) {
                    Toast.makeText(this, "Gagal memulai unduhan.", Toast.LENGTH_SHORT).show()
                }
            }
        }
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                    return
                }
                val now = System.currentTimeMillis()
                if (now - lastBackPressMs < 2000L) {
                    finish()
                } else {
                    lastBackPressMs = now
                    Toast.makeText(
                        this@MainActivity,
                        "Tekan sekali lagi untuk keluar dari WARVIS",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        })
    }

    private fun launchFileChooserIntent(
        filePathCallback: ValueCallback<Array<Uri>>,
        fileChooserParams: WebChromeClient.FileChooserParams?,
        includeCamera: Boolean
    ): Boolean {
        val acceptTypes = fileChooserParams?.acceptTypes
            ?.map { it.trim() }
            ?.filter { it.isNotEmpty() }
            .orEmpty()
        val primaryType = if (acceptTypes.size == 1 && acceptTypes[0].contains("/")) {
            acceptTypes[0]
        } else {
            "*/*"
        }

        val contentIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = primaryType
            if (acceptTypes.size > 1) {
                putExtra(Intent.EXTRA_MIME_TYPES, acceptTypes.toTypedArray())
            }
            if (fileChooserParams?.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            }
        }

        val extraIntents = mutableListOf<Intent>()
        cameraImageUri = null
        if (includeCamera && hasPermission(Manifest.permission.CAMERA)) {
            createCameraImageUri()?.let { uri ->
                cameraImageUri = uri
                extraIntents.add(
                    Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                        putExtra(MediaStore.EXTRA_OUTPUT, uri)
                        addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                    }
                )
            }
        }

        val chooser = Intent(Intent.ACTION_CHOOSER).apply {
            putExtra(Intent.EXTRA_INTENT, contentIntent)
            putExtra(Intent.EXTRA_TITLE, "Pilih Foto / File")
            if (extraIntents.isNotEmpty()) {
                putExtra(Intent.EXTRA_INITIAL_INTENTS, extraIntents.toTypedArray())
            }
        }

        return try {
            fileChooserLauncher.launch(chooser)
            true
        } catch (_: Exception) {
            filePathCallback.onReceiveValue(null)
            pendingFileCallback = null
            cameraImageUri = null
            false
        }
    }

    private fun hasPermission(permission: String): Boolean {
        return ContextCompat.checkSelfPermission(this, permission) ==
            PackageManager.PERMISSION_GRANTED
    }

    private fun createCameraImageUri(): Uri? {
        return try {
            val dir = File(cacheDir, "camera").apply { mkdirs() }
            val file = File(dir, "warvis-${System.currentTimeMillis()}.jpg")
            FileProvider.getUriForFile(this, "${packageName}.fileprovider", file)
        } catch (_: Exception) {
            null
        }
    }

    private fun guessDownloadFilename(
        url: String,
        contentDisposition: String?,
        mimeType: String?
    ): String {
        val guessed = URLUtil.guessFileName(url, contentDisposition, mimeType)
        val cleaned = sanitizeFileName(guessed)
        if (cleaned.contains(".")) return cleaned
        val ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mimeType)?.let { ".$it" }
            ?: when (mimeType?.lowercase()) {
                "application/pdf" -> ".pdf"
                "application/vnd.ms-excel" -> ".xls"
                "text/csv" -> ".csv"
                "text/html" -> ".html"
                else -> ".bin"
            }
        return "$cleaned$ext"
    }

    private fun sanitizeFileName(rawName: String): String {
        val base = rawName.substringAfterLast('/').substringAfterLast('\\')
            .replace(Regex("[^A-Za-z0-9._-]"), "_")
            .trim('_', '.')
        return base.ifBlank { "warvis-file-${System.currentTimeMillis()}" }.take(120)
    }

    inner class DownloadBridge {
        @JavascriptInterface
        fun saveBase64File(dataUrl: String, rawName: String, mimeType: String) {
            try {
                val base64Part = dataUrl.substringAfter("base64,", dataUrl)
                val bytes = Base64.decode(base64Part, Base64.DEFAULT)
                val safeName = sanitizeFileName(rawName)
                val safeMime = mimeType.ifBlank { "application/octet-stream" }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                        put(MediaStore.Downloads.MIME_TYPE, safeMime)
                        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                        put(MediaStore.Downloads.IS_PENDING, 1)
                    }
                    val uri = contentResolver.insert(
                        MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                        values
                    ) ?: throw IllegalStateException("MediaStore insert returned null")

                    contentResolver.openOutputStream(uri)?.use { out ->
                        out.write(bytes)
                    }
                    values.clear()
                    values.put(MediaStore.Downloads.IS_PENDING, 0)
                    contentResolver.update(uri, values, null, null)
                } else {
                    @Suppress("DEPRECATION")
                    val downloadsDir = Environment.getExternalStoragePublicDirectory(
                        Environment.DIRECTORY_DOWNLOADS
                    )
                    downloadsDir.mkdirs()
                    val outFile = File(downloadsDir, safeName)
                    FileOutputStream(outFile).use { it.write(bytes) }
                    MediaScannerConnection.scanFile(
                        this@MainActivity,
                        arrayOf(outFile.absolutePath),
                        arrayOf(safeMime),
                        null
                    )
                }

                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "File tersimpan di Downloads: $safeName",
                        Toast.LENGTH_LONG
                    ).show()
                }
            } catch (_: Exception) {
                notifyError("Gagal menyimpan file ke Downloads.")
            }
        }

        @JavascriptInterface
        fun startVoiceInput() {
            runOnUiThread {
                val currentHost = webView.url?.let { Uri.parse(it).host?.lowercase() }.orEmpty()
                if (currentHost != appHost) {
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('warvis-native-voice-end'));",
                        null
                    )
                    return@runOnUiThread
                }
                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(
                        RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                        RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
                    )
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, "id-ID")
                    putExtra(RecognizerIntent.EXTRA_PROMPT, "Ucapkan perintah WARVIS...")
                }
                try {
                    voiceLauncher.launch(intent)
                } catch (_: ActivityNotFoundException) {
                    Toast.makeText(
                        this@MainActivity,
                        "Layanan suara Google tidak tersedia di perangkat ini.",
                        Toast.LENGTH_SHORT
                    ).show()
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('warvis-native-voice-end'));",
                        null
                    )
                } catch (_: Exception) {
                    Toast.makeText(
                        this@MainActivity,
                        "Gagal membuka perintah suara.",
                        Toast.LENGTH_SHORT
                    ).show()
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('warvis-native-voice-end'));",
                        null
                    )
                }
            }
        }

        @JavascriptInterface
        fun notifyError(message: String) {
            runOnUiThread {
                Toast.makeText(this@MainActivity, message, Toast.LENGTH_SHORT).show()
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
    }

    override fun onDestroy() {
        pendingPermissionRequest?.deny()
        pendingPermissionRequest = null
        pendingFileCallback?.onReceiveValue(null)
        pendingFileCallback = null
        webView.destroy()
        super.onDestroy()
    }
}
