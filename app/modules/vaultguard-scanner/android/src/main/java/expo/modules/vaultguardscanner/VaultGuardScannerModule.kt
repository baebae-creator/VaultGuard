package expo.modules.vaultguardscanner

import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * VaultGuard 기기 점검 모듈.
 *
 * 전부 '읽기'다. 이 모듈은 접근성 서비스(ACCESSIBILITY_SERVICE)나 화면 덮기
 * (SYSTEM_ALERT_WINDOW) 권한을 선언하지 않는다. 앱이 그런 권한을 가지면
 * 보안 앱 자체가 감시 대상이 되므로, 이미 켜진 권한을 읽어 사용자에게 알리고
 * 설정 화면으로 안내하는 방식만 쓴다.
 */
class VaultGuardScannerModule : Module() {

  private val context: Context?
    get() = appContext.reactContext

  private val remotePackages = listOf(
    "com.teamviewer.teamviewer.market.mobile" to "TeamViewer",
    "com.teamviewer.quicksupport.market" to "TeamViewer QuickSupport",
    "com.teamviewer.host.market" to "TeamViewer Host",
    "com.anydesk.anydeskandroid" to "AnyDesk",
    "com.anydesk.adcontrol.ad1" to "AnyDesk Add-On (ad1)",
    "com.carriez.flutter_hbb" to "RustDesk",
    "com.google.chromeremotedesktop" to "Chrome 원격 데스크톱",
    "com.microsoft.rdc.androidx" to "Microsoft 원격 데스크톱",
    "com.splashtop.remote.pad.v2" to "Splashtop",
    "com.sand.airdroid" to "AirDroid",
    "com.sand.airmirror" to "AirMirror",
    "com.apowersoft.mirror" to "ApowerMirror",
    "com.zoho.assist.agent" to "Zoho Assist",
    "it.nanosystems.Supremo" to "Supremo",
    "com.hoptodesk.app" to "HopToDesk",
    "youqu.android.todesk" to "ToDesk",
    "com.oray.sunlogin" to "Sunlogin / AweSun",
    "com.goto.resolve.customer" to "LogMeIn Resolve (GoTo)",
    "com.koushikdutta.vysor" to "Vysor",
    "com.realvnc.viewer.android" to "RealVNC Viewer",
    "tv.parsec.client" to "Parsec",
    "com.limelight" to "Moonlight (화면 스트리밍)"
  )

  override fun definition() = ModuleDefinition {
    Name("VaultGuardScanner")

    AsyncFunction("scan") {
      val ctx = context ?: return@AsyncFunction emptyMap<String, Any?>()
      val pm = ctx.packageManager
      val cr = ctx.contentResolver

      // 1) 켜져 있는 접근성 서비스 — 시스템 설정 문자열을 그대로 읽는다.
      val enabledRaw = try {
        Settings.Secure.getString(cr, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: ""
      } catch (_: Exception) {
        ""
      }
      val accessibility = enabledRaw
        .split(':')
        .filter { it.isNotBlank() && it.contains('/') }
        .map { component ->
          val pkg = component.substringBefore('/')
          var label = pkg
          try {
            val info = pm.getApplicationInfo(pkg, 0)
            label = pm.getApplicationLabel(info).toString()
          } catch (_: Exception) {
            // 가시성 밖 패키지여도 component 문자열로 패키지는 알 수 있다.
          }
          mapOf(
            "id" to component,
            "packageName" to pkg,
            "label" to label
          )
        }

      // 2) 알려진 원격제어 앱 설치 여부 (queries 로 선언한 패키지만 조회)
      val remoteApps = remotePackages.map { (pkg, fallbackLabel) ->
        var installed = false
        var label = fallbackLabel
        var version: String? = null
        try {
          val info = pm.getPackageInfo(pkg, 0)
          installed = true
          version = info.versionName
          label = pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
        } catch (_: Exception) {
          installed = false
        }
        mapOf(
          "packageName" to pkg,
          "label" to label,
          "installed" to installed,
          "versionName" to version
        )
      }

      // 3) 시스템 노출 값
      val overlay = try {
        Settings.canDrawOverlays(ctx)
      } catch (_: Exception) {
        false
      }

      val installUnknown = try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          pm.canRequestPackageInstalls()
        } else {
          @Suppress("DEPRECATION")
          Settings.Secure.getInt(cr, Settings.Secure.INSTALL_NON_MARKET_APPS, 0) == 1
        }
      } catch (_: Exception) {
        false
      }

      val developerOptions = try {
        Settings.Global.getInt(cr, Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0) == 1
      } catch (_: Exception) {
        false
      }

      val adbEnabled = try {
        Settings.Global.getInt(cr, Settings.Global.ADB_ENABLED, 0) == 1
      } catch (_: Exception) {
        false
      }

      val screenLock = try {
        val km = ctx.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        km.isDeviceSecure
      } catch (_: Exception) {
        true
      }

      mapOf(
        "manufacturer" to Build.MANUFACTURER.replaceFirstChar { it.titlecase() },
        "model" to Build.MODEL,
        "androidVersion" to "Android ${Build.VERSION.RELEASE}",
        "sdkInt" to Build.VERSION.SDK_INT,
        "accessibility" to accessibility,
        "remoteApps" to remoteApps,
        "overlayGranted" to overlay,
        "installUnknown" to installUnknown,
        "developerOptions" to developerOptions,
        "adbEnabled" to adbEnabled,
        "screenLock" to screenLock
      )
    }

    AsyncFunction("openAccessibilitySettings") {
      val ctx = context ?: return@AsyncFunction null
      ctx.startActivity(
        Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
    }

    AsyncFunction("openOverlaySettings") {
      val ctx = context ?: return@AsyncFunction null
      val intent = Intent(
        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
        Uri.parse("package:${ctx.packageName}")
      ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      ctx.startActivity(intent)
    }

    AsyncFunction("openDeveloperSettings") {
      val ctx = context ?: return@AsyncFunction null
      ctx.startActivity(
        Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
    }

    AsyncFunction("openAppDetails") { packageName: String ->
      val ctx = context ?: return@AsyncFunction null
      val intent = Intent(
        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
        Uri.fromParts("package", packageName, null)
      ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      ctx.startActivity(intent)
    }
  }
}
