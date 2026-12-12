package expo.modules.vaultguardscanner

import android.app.AppOpsManager
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.view.View
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * VaultGuard 기기 점검 모듈.
 *
 * 전부 '읽기'다. 이 모듈은 접근성 서비스(ACCESSIBILITY_SERVICE)나 화면 덮기
 * (SYSTEM_ALERT_WINDOW) 권한을 선언하지 않는다. 앱이 그런 권한을 가지면
 * 보안 앱 자체가 감시 대상이 되므로, 이미 켜진 권한을 읽어 사용자에게 알리고
 * 설정 화면으로 안내하는 방식만 쓴다.
 *
 * v2 변경
 *  · 화면 덮기/출처 미상 설치는 '이 앱 자신'이 아니라 '다른 앱'의 허용 상태를 본다.
 *    (v1 은 Settings.canDrawOverlays(ctx)·canRequestPackageInstalls() 로 자기 자신만 봐서 항상 false 였다)
 *  · 대상은 manifest <queries> 로 선언한 앱(원격제어·브라우저·메신저·파일관리자)과
 *    켜진 접근성 서비스 앱뿐이다 — 설치 앱 전체를 훑지 않는다.
 *  · 접근성 앱마다 설치 출처(Play 스토어/갤럭시 스토어/직접 설치)와 시스템 앱 여부를 함께 읽는다.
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
    "com.google.chromeremotedesktop" to "Chrome Remote Desktop",
    "com.microsoft.rdc.androidx" to "Microsoft Remote Desktop",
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
    "com.limelight" to "Moonlight (screen streaming)"
  )

  /** APK 를 내려받아 설치 화면을 띄울 수 있는 대표 앱(문자 링크 → APK 설치 경로). */
  private val installerSources = listOf(
    "com.android.chrome" to "Chrome",
    "com.sec.android.app.sbrowser" to "삼성 인터넷",
    "com.sec.android.app.myfiles" to "내 파일",
    "com.google.android.apps.nbu.files" to "Files by Google",
    "com.kakao.talk" to "카카오톡",
    "com.samsung.android.messaging" to "삼성 메시지",
    "com.google.android.apps.messaging" to "Google 메시지",
    "org.telegram.messenger" to "텔레그램",
    "com.nhn.android.search" to "네이버",
    "org.mozilla.firefox" to "Firefox",
    "com.whatsapp" to "WhatsApp"
  )

  private val trustedStores = setOf(
    "com.android.vending",              // Google Play
    "com.sec.android.app.samsungapps",  // Galaxy Store
    "com.skt.skaf.A000Z00040",          // ONE store
    "com.kt.olleh.storefront",
    "com.lguplus.appstore",
    "com.google.android.packageinstaller.preinstalled"
  )

  private fun appOps(ctx: Context): AppOpsManager? =
    ctx.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager

  /** 다른 앱의 AppOp 허용 여부. MODE_DEFAULT 는 권한 부여 상태로 판단한다. */
  private fun opAllowed(ctx: Context, op: String, permission: String, pkg: String): Boolean {
    return try {
      val pm = ctx.packageManager
      val ai = pm.getApplicationInfo(pkg, 0)
      val ops = appOps(ctx) ?: return false
      val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        ops.unsafeCheckOpNoThrow(op, ai.uid, pkg)
      } else {
        @Suppress("DEPRECATION")
        ops.checkOpNoThrow(op, ai.uid, pkg)
      }
      when (mode) {
        AppOpsManager.MODE_ALLOWED -> true
        AppOpsManager.MODE_DEFAULT -> pm.checkPermission(permission, pkg) == PackageManager.PERMISSION_GRANTED
        else -> false
      }
    } catch (_: Exception) {
      false
    }
  }

  private fun overlayAllowed(ctx: Context, pkg: String) =
    opAllowed(ctx, "android:system_alert_window", "android.permission.SYSTEM_ALERT_WINDOW", pkg)

  private fun installAllowed(ctx: Context, pkg: String) =
    opAllowed(ctx, "android:request_install_packages", "android.permission.REQUEST_INSTALL_PACKAGES", pkg)

  private fun installerOf(pm: PackageManager, pkg: String): String? {
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        pm.getInstallSourceInfo(pkg).installingPackageName
      } else {
        @Suppress("DEPRECATION")
        pm.getInstallerPackageName(pkg)
      }
    } catch (_: Exception) {
      null
    }
  }

  private fun labelOf(pm: PackageManager, pkg: String, fallback: String): String {
    return try {
      pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    } catch (_: Exception) {
      fallback
    }
  }

  private fun isInstalled(pm: PackageManager, pkg: String): Boolean {
    return try {
      pm.getApplicationInfo(pkg, 0)
      true
    } catch (_: Exception) {
      false
    }
  }

  override fun definition() = ModuleDefinition {
    Name("VaultGuardScanner")

    /**
     * 화면 안전여백(상단 상태바·컷아웃, 하단 내비게이션 바)을 dp 로 돌려준다.
     *
     * 엣지투엣지(Android 15+) + New Architecture 조합에서 react-native-safe-area-context 가
     * 0 을 보고하는 기기가 있어 헤더가 상태바에 반쯤 잘렸다(갤럭시 S23+ 실측). 그때 창의
     * rootWindowInsets 를 직접 읽어 보정한다.
     *
     * 값은 '앱 내용 뷰' 기준이다. 엣지투엣지면 내용 뷰가 창 전체를 덮으므로 상태바 높이만큼,
     * 창이 이미 시스템 바만큼 들어가 있으면 0 이 된다 — 어느 쪽에서도 과하게 밀지 않는다.
     * UI 스레드에서 읽고, 창이 아직 준비되지 않았으면 빈 맵을 돌려준다(JS 가 재시도).
     * 읽기 전용이며 어떤 권한도 요구하지 않는다.
     */
    AsyncFunction("windowInsets") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.resolve(emptyMap<String, Any?>())
        return@AsyncFunction
      }
      activity.runOnUiThread {
        val out: Map<String, Any?> = try {
          val decor = activity.window?.decorView
          val content = activity.findViewById<View>(android.R.id.content) ?: decor
          val root = decor?.let { ViewCompat.getRootWindowInsets(it) }
          if (root == null || content == null) {
            emptyMap()
          } else {
            val density = activity.resources.displayMetrics.density.takeIf { it > 0f } ?: 1f
            val bars = root.getInsets(
              WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            val ime = root.getInsets(WindowInsetsCompat.Type.ime())

            // 창 안에서 내용 뷰가 차지하지 않는 가장자리(px) — 이만큼은 이미 안전하다.
            val contentLoc = IntArray(2)
            val decorLoc = IntArray(2)
            content.getLocationOnScreen(contentLoc)
            decor.getLocationOnScreen(decorLoc)
            val offsetX = (contentLoc[0] - decorLoc[0]).coerceAtLeast(0)
            val offsetY = (contentLoc[1] - decorLoc[1]).coerceAtLeast(0)
            val gapRight = (decor.width - offsetX - content.width).coerceAtLeast(0)
            val gapBottom = (decor.height - offsetY - content.height).coerceAtLeast(0)

            fun dp(px: Int) = (px.coerceAtLeast(0) / density).toDouble()
            mapOf(
              "top" to dp(bars.top - offsetY),
              "bottom" to dp(bars.bottom - gapBottom),
              "left" to dp(bars.left - offsetX),
              "right" to dp(bars.right - gapRight),
              "imeBottom" to dp(ime.bottom - gapBottom),
              "edgeToEdge" to (offsetY == 0 && gapBottom == 0)
            )
          }
        } catch (_: Exception) {
          emptyMap()
        }
        promise.resolve(out)
      }
    }

    AsyncFunction("scan") {
      val ctx = context ?: return@AsyncFunction emptyMap<String, Any?>()
      val pm = ctx.packageManager
      val cr = ctx.contentResolver
      val self = ctx.packageName

      // 1) 켜져 있는 접근성 서비스 — 시스템 설정 문자열을 그대로 읽는다.
      val enabledRaw = try {
        Settings.Secure.getString(cr, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: ""
      } catch (_: Exception) {
        ""
      }
      val accessibility = enabledRaw
        .split(':')
        .filter { it.isNotBlank() && it.contains('/') }
        .distinct()
        .map { component ->
          val pkg = component.substringBefore('/')
          var label = pkg
          var systemApp = false
          try {
            val info = pm.getApplicationInfo(pkg, 0)
            label = pm.getApplicationLabel(info).toString()
            systemApp = (info.flags and (ApplicationInfo.FLAG_SYSTEM or ApplicationInfo.FLAG_UPDATED_SYSTEM_APP)) != 0
          } catch (_: Exception) {
            // 가시성 밖 패키지여도 component 문자열로 패키지는 알 수 있다.
          }
          val installer = installerOf(pm, pkg)
          mapOf(
            "id" to component,
            "packageName" to pkg,
            "label" to label,
            "systemApp" to systemApp,
            "installer" to installer,
            "fromStore" to (installer != null && trustedStores.contains(installer)),
            "overlay" to overlayAllowed(ctx, pkg)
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
          label = labelOf(pm, pkg, fallbackLabel)
        } catch (_: Exception) {
          installed = false
        }
        mapOf(
          "packageName" to pkg,
          "label" to label,
          "installed" to installed,
          "versionName" to version,
          "overlay" to (installed && overlayAllowed(ctx, pkg))
        )
      }

      // 3) 다른 앱 위에 그리기가 허용된 앱 (조회 가능한 앱 중, 시스템 앱 제외)
      val overlayCandidates = (accessibility.map { it["packageName"] as String } +
        remotePackages.map { it.first } + installerSources.map { it.first })
        .distinct()
        .filter { it != self && isInstalled(pm, it) }
      val overlayApps = overlayCandidates
        .filter { pkg ->
          val sys = try {
            (pm.getApplicationInfo(pkg, 0).flags and ApplicationInfo.FLAG_SYSTEM) != 0
          } catch (_: Exception) {
            false
          }
          !sys && overlayAllowed(ctx, pkg)
        }
        .map { pkg -> mapOf("packageName" to pkg, "label" to labelOf(pm, pkg, pkg)) }

      // 4) '출처를 알 수 없는 앱 설치'가 허용된 앱 (브라우저·메신저·파일관리자 + 접근성 앱)
      val installApps = (installerSources.map { it.first } + accessibility.map { it["packageName"] as String })
        .distinct()
        .filter { it != self && isInstalled(pm, it) && installAllowed(ctx, it) }
        .map { pkg ->
          val fallback = installerSources.firstOrNull { it.first == pkg }?.second ?: pkg
          mapOf("packageName" to pkg, "label" to labelOf(pm, pkg, fallback))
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
        "version" to 2,
        "manufacturer" to Build.MANUFACTURER.replaceFirstChar { it.titlecase() },
        "model" to Build.MODEL,
        "androidVersion" to "Android ${Build.VERSION.RELEASE}",
        "sdkInt" to Build.VERSION.SDK_INT,
        "securityPatch" to (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) Build.VERSION.SECURITY_PATCH else ""),
        "accessibility" to accessibility,
        "remoteApps" to remoteApps,
        "overlayApps" to overlayApps,
        "installApps" to installApps,
        "overlayGranted" to overlayApps.isNotEmpty(),
        "installUnknown" to installApps.isNotEmpty(),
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
      null
    }

    AsyncFunction("openOverlaySettings") {
      val ctx = context ?: return@AsyncFunction null
      // 특정 앱이 아니라 '다른 앱 위에 표시' 전체 목록으로 보낸다.
      ctx.startActivity(
        Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
      null
    }

    AsyncFunction("openInstallSourceSettings") {
      val ctx = context ?: return@AsyncFunction null
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES)
      } else {
        Intent(Settings.ACTION_SECURITY_SETTINGS)
      }
      ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      null
    }

    AsyncFunction("openDeveloperSettings") {
      val ctx = context ?: return@AsyncFunction null
      ctx.startActivity(
        Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
      null
    }

    AsyncFunction("openSecuritySettings") {
      val ctx = context ?: return@AsyncFunction null
      ctx.startActivity(
        Intent(Settings.ACTION_SECURITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
      null
    }

    AsyncFunction("openAppDetails") { packageName: String ->
      val ctx = context ?: return@AsyncFunction null
      val intent = Intent(
        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
        Uri.fromParts("package", packageName, null)
      ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      ctx.startActivity(intent)
      null
    }
  }
}
