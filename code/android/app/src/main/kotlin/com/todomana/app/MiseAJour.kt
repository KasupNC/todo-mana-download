package com.todomana.app

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import androidx.core.content.IntentCompat
import androidx.core.content.pm.PackageInfoCompat
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.security.MessageDigest

/**
 * Les mises à jour de la version publique viennent de GitHub, sans compte. La page choisit la version (src/coeur/majandroid.ts) ; ici, on lit la liste, on télécharge, on contrôle, puis on demande à Android d'installer.
 * Android refuse de lui-même un fichier signé par une autre clé que la nôtre.
 * La version d'essai lit un dépôt privé à la place, avec une clé GitHub que la personne crée et colle une fois (2027-01-01). Cette clé reste dans le coffre du téléphone et ne part que vers api.github.com.
 */
object MiseAJour {
  private val essai get() = BuildConfig.FLAVOR == "essai"
  private const val LIST = "https://api.github.com/repos/KasupNC/todo-mana-download/releases?per_page=100"
  private const val PLACE = "/KasupNC/todo-mana-download/releases/download/"
  /** Dépôt des versions d'essai : essai.json décrit le fichier déposé à côté de lui (scripts/depot-essai.mjs). */
  private const val TRIAL = "https://api.github.com/repos/${BuildConfig.DEPOT}/contents/android/"
  /** Là où une version d'essai peut être déposée : deux branches, la plus récente compte. */
  private val REFS = BuildConfig.BRANCHES.split(' ')
  /** Nom de la clé GitHub dans le coffre. */
  const val KEY = "depot"
  private const val MAX = 200L * 1024 * 1024
  /** « place » : le téléphone est plein ; « reseau » : coupure ; « fichier » : ce n'est pas le fichier attendu ; « cle » : GitHub refuse la clé d'une version d'essai. */
  class Souci(val why: String) : Exception(why)

  /** Version publique : la liste des « Releases », telle que GitHub la donne. Version d'essai : ce qui est déposé, « [{"ref":0,"file":{…}}] », ou la première réponse si rien ne se lit. */
  fun list(key: String = "", get: (String, String) -> Appel.Answer = Appel::get): Appel.Answer {
    if (!essai) return get(LIST, "")
    val all = REFS.map { get(trial("essai.json", it), key) }
    if (all.none { it.status == 200 }) return all.first()
    return Appel.Answer(200, "application/json", all.withIndex().filter { it.value.status == 200 }.joinToString(",", "[", "]") { """{"ref":${it.index},"file":${it.value.body}}""" })
  }
  private fun trial(name: String, ref: String) = "$TRIAL$name?ref=$ref"
  /** Le fichier d'une version d'essai : la page dit seulement dans quelle branche. */
  fun trialFile(ref: Int): String = trial("Todo-Mana-essai.apk", REFS[ref])

  /** Un fichier de nos versions, puis le serveur de fichiers de GitHub où il mène. */
  fun allowed(url: URI, first: Boolean, trial: Boolean = essai): Boolean = url.scheme == "https" && url.userInfo == null && url.port == -1 && when { !first -> url.host.orEmpty().endsWith(".githubusercontent.com"); trial -> "$url".startsWith(TRIAL) && ".." !in "$url"; else -> url.host == "github.com" && url.normalize().path.startsWith(PLACE) }
  private fun file(context: Context) = File(File(context.cacheDir, "maj").apply { mkdirs() }, "Todo-Mana.apk")

  fun download(context: Context, url: String, size: Long, sha256: String, key: String = "", may: (URI, Boolean) -> Boolean = { u, first -> allowed(u, first) }, tell: (Int) -> Unit): File {
    var to = URI(url); require(may(to, true) && size in 1..MAX && Regex("[0-9a-f]{64}").matches(sha256)) { "Adresse refusée" }
    val out = file(context); out.delete(); if (out.parentFile!!.usableSpace < size * 2) throw Souci("place")
    try {
      var c = ask(to, key); var hops = 0
      while (c.responseCode in 300..399) { val next = c.getHeaderField("Location").orEmpty(); c.disconnect(); to = to.resolve(next); if (++hops > 4 || !may(to, false)) throw Souci("fichier"); c = ask(to) }
      try {
        if (c.responseCode == 401) throw Souci("cle")
        if (c.responseCode != 200) throw Souci("reseau")
        val sum = MessageDigest.getInstance("SHA-256"); var got = 0L; var said = -1; val part = ByteArray(64 * 1024)
        c.inputStream.use { from -> out.outputStream().use { file ->
          while (true) { val n = from.read(part); if (n < 0) break; got += n; if (got > size) throw Souci("fichier"); sum.update(part, 0, n); file.write(part, 0, n); val p = (got * 100 / size).toInt(); if (p != said) { said = p; tell(p) } }
        } }
        if (got != size) throw Souci("reseau")
        if (sum.digest().joinToString("") { "%02x".format(it) } != sha256) throw Souci("fichier")
      } finally { c.disconnect() }
      return out
    } catch (e: Exception) { out.delete(); throw if (e is IOException) Souci("reseau") else e }
  }
  /** « key » : pour la première adresse seulement, jamais pour celle où elle mène. */
  private fun ask(to: URI, key: String = "") = (to.toURL().openConnection() as HttpURLConnection).apply {
    connectTimeout = 15_000; readTimeout = 30_000; instanceFollowRedirects = false; setRequestProperty("User-Agent", "TodoMana")
    if (key.isNotEmpty()) { setRequestProperty("Accept", "application/vnd.github.raw+json"); setRequestProperty("Authorization", "Bearer $key") }
  }

  /** Todo Mana, et une version plus récente que celle-ci. */
  fun check(context: Context) {
    val i = context.packageManager.getPackageArchiveInfo(file(context).path, 0)
    if (i == null || i.packageName != context.packageName || PackageInfoCompat.getLongVersionCode(i) <= BuildConfig.VERSION_CODE) { file(context).delete(); throw Souci("fichier") }
  }

  /** Android montre sa propre question, puis ferme Todo Mana le temps de l'installer. Ce qui se passe ensuite arrive à « Installation ». */
  @Synchronized fun install(context: Context) {
    val file = file(context); if (!file.isFile) throw Souci("fichier")
    prefs(context).edit().remove(SESSION).commit()
    val installer = context.packageManager.packageInstaller; for (s in installer.mySessions) runCatching { installer.abandonSession(s.sessionId) }
    val x = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL); x.setAppPackageName(context.packageName); x.setSize(file.length())
    if (Build.VERSION.SDK_INT >= 31) x.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
    val id = installer.createSession(x)
    installer.openSession(id).use { s ->
      s.openWrite("todomana", 0, file.length()).use { out -> file.inputStream().use { it.copyTo(out) }; s.fsync(out) }
      prefs(context).edit().putBoolean("maj", true).putInt(SESSION, id).commit()
      s.commit(PendingIntent.getBroadcast(context, id, Intent(context, Installation::class.java), PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0).intentSender)
    }
  }
  /** L'installation en cours. Android répond aussi pour celles que nous venons d'abandonner. */
  private const val SESSION = "installation"
  private fun prefs(context: Context) = context.getSharedPreferences("ecran", Context.MODE_PRIVATE)

  /** La page, si elle est ouverte : pourquoi l'installation ne s'est pas faite. */
  @Volatile var heard: ((String) -> Unit)? = null
  fun answer(context: Context, intent: Intent) {
    if (intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1) != prefs(context).getInt(SESSION, -2)) return
    val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
    if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) { val ask = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java); if (ask != null) context.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return }
    if (status == PackageInstaller.STATUS_SUCCESS) return
    android.util.Log.w("TodoMana", "Mise à jour refusée : $status ${intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)}")
    prefs(context).edit().remove("maj").apply()
    heard?.invoke(when (status) { PackageInstaller.STATUS_FAILURE_ABORTED -> "annulee"; PackageInstaller.STATUS_FAILURE_STORAGE -> "place"; else -> "refusee" })
  }
  /** Android vient de remplacer Todo Mana, fermé pendant l'installation : une notification permet de le rouvrir. */
  fun done(context: Context) {
    file(context).delete(); if (!prefs(context).getBoolean("maj", false)) return
    prefs(context).edit().remove("maj").apply(); Rappels.updated(context)
  }
}

class Installation : BroadcastReceiver() { override fun onReceive(context: Context, intent: Intent) = MiseAJour.answer(context, intent) }
