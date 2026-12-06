package expo.modules.wagpip

import android.app.Activity
import android.app.PictureInPictureParams
import android.content.pm.PackageManager
import android.os.Build
import android.util.Rational
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Picture-in-picture for the partner's navigation screen: while it is enabled, pressing Home (or switching app)
 * shrinks the app into a small floating window instead of hiding it, like delivery apps do.
 * Android 12+ enters it by itself (auto-enter); Android 8-11 enters it from the "user is leaving" signal.
 */
class WagPipModule : Module() {
  private var enabled = false

  private fun activity(): Activity? = appContext.currentActivity

  private fun supported(): Boolean {
    val a = activity() ?: return false
    return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
      a.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
  }

  private fun params(): PictureInPictureParams {
    val b = PictureInPictureParams.Builder().setAspectRatio(Rational(3, 4))
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      b.setAutoEnterEnabled(enabled)
      b.setSeamlessResizeEnabled(false)
    }
    return b.build()
  }

  private fun apply() {
    val a = activity() ?: return
    if (!supported()) return
    try {
      a.setPictureInPictureParams(params())
    } catch (_: Throwable) {
      // The manifest does not allow it (older build): nothing to do.
    }
  }

  override fun definition() = ModuleDefinition {
    Name("WagPip")

    Function("isSupported") { supported() }

    Function("isInPip") {
      val a = activity()
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && a != null && a.isInPictureInPictureMode
    }

    AsyncFunction("setEnabled") { on: Boolean ->
      enabled = on
      apply()
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("enter") {
      val a = activity()
      if (a != null && supported()) {
        try { a.enterPictureInPictureMode(params()) } catch (_: Throwable) {}
      }
    }.runOnQueue(Queues.MAIN)

    OnUserLeavesActivity {
      // Android 12+ handles this itself through auto-enter.
      if (!enabled || Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) return@OnUserLeavesActivity
      val a = activity() ?: return@OnUserLeavesActivity
      if (!supported()) return@OnUserLeavesActivity
      a.runOnUiThread {
        try { a.enterPictureInPictureMode(params()) } catch (_: Throwable) {}
      }
    }
  }
}
