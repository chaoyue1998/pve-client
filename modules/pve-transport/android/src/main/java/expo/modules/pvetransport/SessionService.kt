package expo.modules.pvetransport

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ComponentName
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat

class SessionService : Service() {
  override fun onBind(intent: Intent?) = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val channel = "pve-shell"
    if (Build.VERSION.SDK_INT >= 26) {
      getSystemService(NotificationManager::class.java).createNotificationChannel(
        NotificationChannel(channel, getString(R.string.pve_session_channel), NotificationManager.IMPORTANCE_LOW)
      )
    }
    val open = Intent.makeMainActivity(ComponentName(packageName, "$packageName.MainActivity"))
    val notification = NotificationCompat.Builder(this, channel)
      .setSmallIcon(R.drawable.pve_terminal)
      .setContentTitle(getString(R.string.pve_session_active))
      .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE))
      .setOngoing(true)
      .setSilent(true)
      .build()
    try {
      startForeground(1031, notification)
    } catch (_: IllegalStateException) {
      stopSelf(startId)
    } catch (_: SecurityException) {
      stopSelf(startId)
    }
    return START_NOT_STICKY
  }
}
