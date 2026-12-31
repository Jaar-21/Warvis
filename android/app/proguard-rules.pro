# Keep JS bridge methods if minification is enabled later
-keepclassmembers class id.warvis.app.MainActivity$DownloadBridge {
    @android.webkit.JavascriptInterface <methods>;
}
