plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val appUrl = (project.findProperty("warvisUrl") as String?)?.trim().takeUnless { it.isNullOrEmpty() }
    ?: "https://warvis.vercel.app"
val appVersionCode = (project.findProperty("versionCode") as String?)?.toIntOrNull() ?: 1
val appVersionName = (project.findProperty("versionName") as String?)?.trim().takeUnless { it.isNullOrEmpty() }
    ?: "0.1.0"

val ksFilePath = (project.findProperty("keystoreFile") as String?)?.trim().takeUnless { it.isNullOrEmpty() }
val ksPassword = (project.findProperty("keystorePassword") as String?) ?: ""
val ksAlias = (project.findProperty("keyAlias") as String?) ?: ""
val ksKeyPassword = (project.findProperty("keyPassword") as String?) ?: ""

android {
    namespace = "id.warvis.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "id.warvis.app"
        minSdk = 24
        targetSdk = 35
        versionCode = appVersionCode
        versionName = appVersionName

        buildConfigField("String", "APP_URL", "\"${appUrl.replace("\"", "\\\"")}\"")
    }

    buildFeatures {
        buildConfig = true
    }

    signingConfigs {
        if (ksFilePath != null && file(ksFilePath).exists()) {
            create("release") {
                storeFile = file(ksFilePath)
                storePassword = ksPassword
                keyAlias = ksAlias
                keyPassword = ksKeyPassword
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfig = signingConfigs.findByName("release")
                ?: signingConfigs.getByName("debug")
        }
        debug {
            applicationIdSuffix = ".debug"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("androidx.webkit:webkit:1.12.1")
}
