package com.todomana.app

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import androidx.core.content.FileProvider
import java.io.File
import java.io.InputStream
import java.util.UUID

/** Images et fichiers joints : fichiers/<identifiant>/<nom>, dans le dossier privé de l'application, comme sous Windows. */
class Fichiers(private val context: Context) {
  val root = File(context.filesDir, "fichiers")
  /** Fichiers choisis ou en cours d'écriture, pas encore gardés : un dossier par fichier, vidé à chaque ouverture. */
  private val waiting = File(context.cacheDir, "attente")

  private fun id(s: String): String { require(Regex("[A-Za-z0-9_-]{1,64}").matches(s)) { "Identifiant refusé" }; return s }
  fun file(id: String, name: String) = File(File(root, id(id)), safe(name))
  fun staged(token: String): File = File(waiting, id(token)).listFiles()?.firstOrNull() ?: throw IllegalStateException(dit("Choisissez à nouveau le fichier.", "Choose the file again.", "Elige el archivo de nuevo."))
  fun stage(name: String): Pair<String, File> { val token = UUID.randomUUID().toString(); val dir = File(waiting, token); dir.mkdirs(); return token to File(dir, safe(name)) }
  fun forget() { waiting.deleteRecursively() }

  /** Garde un fichier choisi : une copie ailleurs, puis un changement de nom, pour ne jamais laisser un fichier à moitié écrit. */
  fun keep(token: String, id: String, name: String) { val from = staged(token); val to = file(id, name); to.parentFile?.mkdirs(); if (!from.renameTo(to)) { from.copyTo(to, true); from.delete() } }
  fun clean(keep: Set<String>) { root.listFiles()?.forEach { if (it.name !in keep) it.deleteRecursively() } }

  fun drop(ids: List<String>) { ids.forEach { File(root, id(it)).deleteRecursively() } }

  class Info(val name: String, val size: Long, val mime: String)
  fun info(uri: Uri): Info {
    var name = ""; var size = -1L
    runCatching { context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c -> if (c.moveToFirst()) { name = c.getString(0).orEmpty(); if (!c.isNull(1)) size = c.getLong(1) } } }
    val mime = context.contentResolver.getType(uri).orEmpty()
    if (name.isEmpty()) name = uri.lastPathSegment?.substringAfterLast('/')?.ifEmpty { null } ?: dit("fichier", "file", "archivo")
    if ('.' !in name) MimeTypeMap.getSingleton().getExtensionFromMimeType(mime)?.let { name += ".$it" }
    return Info(name, size, mime)
  }
  /** Copie ce que la personne a choisi. Null : trop lourd, rien n'est gardé. */
  fun take(uri: Uri, name: String, max: Long): Pair<String, File>? {
    val (token, file) = stage(name)
    val ok = open(uri).use { from -> file.outputStream().use { to -> copy(from, to, max) } }
    if (!ok) { file.parentFile?.deleteRecursively(); return null }
    return token to file
  }
  private fun open(uri: Uri): InputStream = context.contentResolver.openInputStream(uri) ?: throw IllegalStateException(dit("Ce fichier ne peut pas être ouvert.", "This file can’t be opened.", "Este archivo no se puede abrir."))
  private fun copy(from: InputStream, to: java.io.OutputStream, max: Long): Boolean { val buf = ByteArray(128 * 1024); var n = 0L; while (true) { val r = from.read(buf); if (r < 0) return true; n += r; if (n > max) return false; to.write(buf, 0, r) } }
  fun write(from: File, uri: Uri) { (context.contentResolver.openOutputStream(uri, "wt") ?: throw IllegalStateException(dit("Ce dossier ne permet pas d’écrire.", "This folder doesn’t allow writing.", "No se puede escribir en esta carpeta."))).use { out -> from.inputStream().use { it.copyTo(out) } } }

  /** Copie de secours, sans rien demander : dans Téléchargements, dossier « Todo Mana ». Rend l'endroit, à dire à la personne. */
  fun safety(token: String, name: String): String {
    val from = staged(token)
    if (Build.VERSION.SDK_INT >= 29) {
      val v = ContentValues().apply { put(MediaStore.Downloads.DISPLAY_NAME, name); put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream"); put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Todo Mana"); put(MediaStore.Downloads.IS_PENDING, 1) }
      val r = context.contentResolver; val uri = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v) ?: throw IllegalStateException(dit("La copie de secours n’a pas pu être faite.", "The safety copy could not be made.", "No se pudo hacer la copia de seguridad."))
      try { write(from, uri); r.update(uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null) } catch (e: Exception) { r.delete(uri, null, null); throw e }
      return dit("Téléchargements, dossier « Todo Mana »", "Downloads, “Todo Mana” folder", "Descargas, carpeta «Todo Mana»")
    }
    // Avant Android 10, écrire là demanderait un accès à tous les fichiers : on reste dans le dossier de l'application.
    val dir = context.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS) ?: throw IllegalStateException(dit("La copie de secours n’a pas pu être faite.", "The safety copy could not be made.", "No se pudo hacer la copia de seguridad."))
    from.copyTo(File(dir, safe(name)), true); return "Android/data/${context.packageName}/files/Documents"
  }

  /** Les copies de secours de plus de 30 jours s'en vont : la personne en a été prévenue quand elles ont été faites. Android ne laisse effacer que les fichiers faits par Todo Mana. */
  fun tidy(now: Long = System.currentTimeMillis()) {
    val before = now - SAFETY_DAYS * 86_400_000L
    if (Build.VERSION.SDK_INT >= 29) {
      val r = context.contentResolver; val all = MediaStore.Downloads.EXTERNAL_CONTENT_URI; val old = mutableListOf<Uri>()
      r.query(all, arrayOf(MediaStore.Downloads._ID, MediaStore.Downloads.DISPLAY_NAME), "${MediaStore.Downloads.RELATIVE_PATH} = ? AND ${MediaStore.Downloads.DATE_ADDED} < ?", arrayOf(Environment.DIRECTORY_DOWNLOADS + "/Todo Mana/", "${before / 1000}"), null)
        ?.use { c -> while (c.moveToNext()) if (SAFETY.matches(c.getString(1) ?: "")) old += ContentUris.withAppendedId(all, c.getLong(0)) }
      old.forEach { runCatching { r.delete(it, null, null) } }
    }
    context.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS)?.listFiles { f -> SAFETY.matches(f.name) && f.lastModified() < before }?.forEach { it.delete() }
  }

  private fun shared(file: File): Uri = FileProvider.getUriForFile(context, "${context.packageName}.fichiers", file)
  fun mime(name: String): String = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream"
  /** Une application jointe s'installerait avec l'autorisation donnée à Todo Mana pour ses propres mises à jour : elle ne s'ouvre jamais d'ici. */
  fun installs(file: File): Boolean = Regex("\\.(apk|apks|apkm|xapk)$", RegexOption.IGNORE_CASE).containsMatchIn(file.name) || mime(file.name) == "application/vnd.android.package-archive"
  fun view(file: File): Intent = Intent(Intent.ACTION_VIEW).setDataAndType(shared(file), mime(file.name)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
  fun send(file: File): Intent = Intent.createChooser(Intent(Intent.ACTION_SEND).setType(mime(file.name)).putExtra(Intent.EXTRA_STREAM, shared(file)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).apply { clipData = android.content.ClipData.newRawUri(file.name, shared(file)) }, null)

  companion object {
    private const val SAFETY_DAYS = 30
    /** Les noms donnés par src/mobile/nuage.ts et pont.ts, dans les trois langues, avec leur date. Une sauvegarde faite par la personne n'y ressemble pas. */
    val SAFETY = Regex("(Avant synchronisation|Avant restauration|Before sync|Before restoring|Antes de sincronizar|Antes de restaurar) \\d{4}-\\d\\d-\\d\\d \\d\\dh\\d\\d( ?\\(\\d+\\))?\\.todomana")
    /** Ces signes invisibles changent le sens de lecture : « fdp.apk » s'afficherait « apk.pdf ». */
    private val TURNS = Regex("[\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]")
    /** Même règle que src/windows/files.ts : un nom accepté partout, pour que les fichiers voyagent entre appareils. */
    fun safe(name: String): String {
      var n = name.substringAfterLast('/').substringAfterLast('\\').replace(TURNS, "").replace(Regex("[<>:\"/\\\\|?*\\u0000-\\u001f]"), "_").replace(Regex("[. ]+$"), "").takeLast(120)
      if (n.isEmpty() || Regex("^(con|prn|aux|nul|com\\d|lpt\\d)(\\.|$)", RegexOption.IGNORE_CASE).containsMatchIn(n)) n = "_$n"
      return n
    }
  }
}
