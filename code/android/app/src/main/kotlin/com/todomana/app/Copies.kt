package com.todomana.app

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import android.provider.MediaStore.Downloads
import android.system.ErrnoException
import android.system.OsConstants
import java.io.File
import java.io.FileNotFoundException

/**
 * Le dossier des copies automatiques : lister, écrire, lire, effacer. Quand copier et quoi garder : src/mobile/copies.ts.
 * « folder » : « Download/… », où Android laisse une application écrire sans rien demander depuis Android 10, ou l'adresse d'un dossier choisi par la personne.
 */
object Copies {
  /** « place » : plus de place ; « dossier » : il a disparu, ou Todo Mana n'y a plus droit ; « autre ». */
  class Souci(val why: String, from: Throwable? = null) : Exception(why, from)
  private const val MIME = "application/octet-stream"
  /** Le nom d'une copie pas encore finie. */
  private const val PART = ".partiel"
  private const val RIGHTS = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION

  fun why(e: Throwable): String {
    val all = generateSequence(e) { it.cause }.take(8).toList()
    return (all.firstOrNull { it is Souci } as Souci?)?.why ?: if (all.any { (it is ErrnoException && it.errno == OsConstants.ENOSPC) || "ENOSPC" in it.message.orEmpty() }) "place" else if (all.any { it is SecurityException || it is FileNotFoundException || it is IllegalArgumentException }) "dossier" else "autre"
  }
  private fun chosen(folder: String) = folder.startsWith("content:")
  private fun root(folder: String): Uri = Uri.parse(folder).let { DocumentsContract.buildDocumentUriUsingTree(it, DocumentsContract.getTreeDocumentId(it)) }

  @SuppressLint("InlinedApi") private fun list(context: Context, folder: String): List<Pair<String, Uri>> {
    val tree = if (chosen(folder)) Uri.parse(folder) else null; val r = context.contentResolver
    val found = if (tree != null) r.query(DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree)), arrayOf(Document.COLUMN_DISPLAY_NAME, Document.COLUMN_DOCUMENT_ID), null, null, null)
      else r.query(Downloads.EXTERNAL_CONTENT_URI, arrayOf(Downloads.DISPLAY_NAME, Downloads._ID), "${Downloads.RELATIVE_PATH} = ?", arrayOf("$folder/"), null)
    return (found ?: throw Souci("dossier")).use { c -> buildList { while (c.moveToNext()) add(c.getString(0).orEmpty() to if (tree != null) DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(1)) else Uri.withAppendedPath(Downloads.EXTERNAL_CONTENT_URI, c.getString(1))) } }
  }
  private fun remove(context: Context, folder: String, uri: Uri) { if (chosen(folder)) DocumentsContract.deleteDocument(context.contentResolver, uri) else context.contentResolver.delete(uri, null, null) }

  fun names(context: Context, folder: String): List<String> = list(context, folder).map { it.first }
  /** Écrit d'abord à côté : une copie coupée au milieu ne remplace jamais une bonne copie, et ne porte pas son nom. */
  @SuppressLint("InlinedApi") fun write(context: Context, folder: String, from: File, name: String) {
    val r = context.contentResolver; val files = Fichiers(context); val old = list(context, folder).filter { it.first == name }.map { it.second }
    if (chosen(folder)) {
      val part = DocumentsContract.createDocument(r, root(folder), MIME, name + PART) ?: throw Souci("dossier")
      try { files.write(from, part) } catch (e: Exception) { runCatching { DocumentsContract.deleteDocument(r, part) }; throw e }
      old.forEach { DocumentsContract.deleteDocument(r, it) }
      // Certaines applications de fichiers ne savent pas renommer.
      if (runCatching { DocumentsContract.renameDocument(r, part, name) }.getOrNull() == null) { files.write(from, DocumentsContract.createDocument(r, root(folder), MIME, name) ?: throw Souci("dossier")); DocumentsContract.deleteDocument(r, part) }
      return
    }
    val uri = r.insert(Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply { put(Downloads.DISPLAY_NAME, if (old.isEmpty()) name else name + PART); put(Downloads.MIME_TYPE, MIME); put(Downloads.RELATIVE_PATH, folder); put(Downloads.IS_PENDING, 1) }) ?: throw Souci("dossier")
    try { files.write(from, uri) } catch (e: Exception) { runCatching { r.delete(uri, null, null) }; throw e }
    old.forEach { r.delete(it, null, null) }
    r.update(uri, ContentValues().apply { put(Downloads.DISPLAY_NAME, name); put(Downloads.IS_PENDING, 0) }, null, null)
  }
  fun read(context: Context, folder: String, name: String, to: File) {
    val uri = list(context, folder).firstOrNull { it.first == name }?.second ?: throw Souci("autre")
    (context.contentResolver.openInputStream(uri) ?: throw Souci("autre")).use { from -> to.outputStream().use { from.copyTo(it) } }
  }
  fun drop(context: Context, folder: String, name: String) { list(context, folder).filter { it.first == name }.forEach { remove(context, folder, it.second) } }

  // ---------------------------------------------------------------- dossier choisi par la personne

  fun ask(): Intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(RIGHTS or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
  /** Garde le droit d'écrire dans ce dossier, même après un redémarrage, et rend celui de l'ancien. Un dossier où l'écriture échoue n'est pas pris. */
  fun take(context: Context, uri: Uri): String {
    val r = context.contentResolver; r.takePersistableUriPermission(uri, RIGHTS); val folder = uri.toString(); val proof = File(context.cacheDir, "essai-copie")
    try { proof.writeText("Todo Mana"); write(context, folder, proof, "Todo Mana.essai"); drop(context, folder, "Todo Mana.essai") } catch (e: Exception) { runCatching { r.releasePersistableUriPermission(uri, RIGHTS) }; throw e } finally { proof.delete() }
    r.persistedUriPermissions.filter { it.uri != uri }.forEach { runCatching { r.releasePersistableUriPermission(it.uri, RIGHTS) } }
    return folder
  }
  /** De quoi montrer ce dossier à la personne, du plus précis au plus général. */
  fun show(folder: String): List<Intent> {
    val look = { uri: Uri -> Intent(Intent.ACTION_VIEW).setDataAndType(uri, Document.MIME_TYPE_DIR) }
    return if (chosen(folder)) listOf(look(root(folder)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)) else listOf(look(DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:$folder")), Intent(DownloadManager.ACTION_VIEW_DOWNLOADS))
  }
}
