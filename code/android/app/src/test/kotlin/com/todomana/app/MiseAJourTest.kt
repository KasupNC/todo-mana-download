package com.todomana.app

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import java.net.URI
import java.security.MessageDigest
import kotlin.concurrent.thread

@RunWith(RobolectricTestRunner::class)
class MiseAJourTest {
  private val context: Context = ApplicationProvider.getApplicationContext()
  private fun sum(b: ByteArray) = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }
  /** Répond à chaque demande, dans l'ordre. */
  private fun server(vararg answers: ByteArray): Int {
    val s = ServerSocket(0, 5, InetAddress.getByName("127.0.0.1"))
    thread(isDaemon = true) { for (a in answers) s.accept().use { c -> val r = c.getInputStream().bufferedReader(); while (!r.readLine().isNullOrEmpty()) { /* fin de la demande */ }; c.getOutputStream().apply { write(a); flush() } } }
    return s.localPort
  }
  private fun page(head: String, body: ByteArray, length: Int = body.size) = "HTTP/1.1 $head\r\nContent-Length: $length\r\nConnection: close\r\n\r\n".toByteArray() + body
  private fun why(work: () -> Unit): String = try { work(); "" } catch (e: MiseAJour.Souci) { e.why }

  @Test fun seulementNosFichiers() {
    val place = "https://github.com/KasupNC/todo-mana-download/releases/download/"
    assertTrue(MiseAJour.allowed(URI("${place}android-v0.5.1/Todo-Mana.apk"), true, false))
    for (u in listOf("http://github.com/KasupNC/todo-mana-download/releases/download/x", "https://github.com/autre/depot/releases/download/x", "$place../../../../autre/depot/x", "https://github.com@exemple.fr/KasupNC/todo-mana-download/releases/download/x", "https://exemple.fr/x")) assertFalse(u, MiseAJour.allowed(URI(u), true, false))
    assertTrue(MiseAJour.allowed(URI("https://release-assets.githubusercontent.com/x?sig=1"), false))
    for (u in listOf("https://exemple.fr/x", "http://release-assets.githubusercontent.com/x", "https://githubusercontent.com.exemple.fr/x")) assertFalse(u, MiseAJour.allowed(URI(u), false))
  }
  /** Version d'essai : le dépôt privé, et lui seul. */
  @Test fun seulementLeDepotDEssai() {
    assumeTrue(BuildConfig.BRANCHES.split(' ').size == 2)
    assertTrue(MiseAJour.allowed(URI(MiseAJour.trialFile(0)), true)); assertTrue(MiseAJour.allowed(URI(MiseAJour.trialFile(1)), true))
    for (u in listOf("https://api.github.com/repos/KasupNC/autre/contents/android/x", "https://api.github.com/repos/${BuildConfig.DEPOT}/contents/android/../../../autre", "https://api.github.com@exemple.fr/repos/${BuildConfig.DEPOT}/contents/android/x", "http://api.github.com/repos/${BuildConfig.DEPOT}/contents/android/x", "https://github.com/KasupNC/todo-mana-download/releases/download/x")) assertFalse(u, MiseAJour.allowed(URI(u), true))
  }
  @Test fun reunitCeQuiEstDepose() {
    assumeTrue(BuildConfig.BRANCHES.split(' ').size == 2)
    val asked = ArrayList<String>(); fun list(vararg r: Int) = MiseAJour.list("github_pat_x") { url, key -> asked += "$url $key"; Appel.Answer(r[(asked.size - 1) % r.size], "application/json", """{"code":${asked.size}}""") }
    assertEquals("""[{"ref":0,"file":{"code":1}},{"ref":1,"file":{"code":2}}]""", list(200, 200).body); assertTrue(asked.all { it.startsWith("https://api.github.com/repos/${BuildConfig.DEPOT}/contents/android/essai.json?ref=") && it.endsWith(" github_pat_x") })
    assertEquals("""[{"ref":1,"file":{"code":4}}]""", list(404, 200).body); assertEquals(401, list(401, 401).status); assertEquals(404, list(404, 404).status)
  }
  /** La clé part vers la première adresse, jamais vers celle où elle mène. */
  @Test fun laCleNeSuitPasLesRenvois() {
    val file = ByteArray(5000) { 7 }; val heads = java.util.Collections.synchronizedList(ArrayList<String>()); val s = ServerSocket(0, 5, InetAddress.getByName("127.0.0.1"))
    thread(isDaemon = true) { for (a in listOf(page("302 Found\r\nLocation: /suite", ByteArray(0)), page("200 OK", file), page("401 Unauthorized", ByteArray(0)))) s.accept().use { c -> val r = c.getInputStream().bufferedReader(); val h = StringBuilder(); while (true) { val l = r.readLine(); if (l.isNullOrEmpty()) break; h.appendLine(l) }; heads += h.toString(); c.getOutputStream().apply { write(a); flush() } } }
    val may = { u: URI, _: Boolean -> u.host == "127.0.0.1" }; val url = "http://127.0.0.1:${s.localPort}/x"
    assertTrue(MiseAJour.download(context, url, file.size.toLong(), sum(file), "github_pat_x", may) {}.readBytes().contentEquals(file))
    assertTrue("Authorization: Bearer github_pat_x" in heads[0] && "application/vnd.github.raw+json" in heads[0]); assertFalse("github_pat_x" in heads[1])
    assertEquals("cle", why { MiseAJour.download(context, url, file.size.toLong(), sum(file), "github_pat_x", may) {} })
  }
  @Test fun telechargeEtControle() {
    val file = ByteArray(200_000) { (it % 251).toByte() }; val good = sum(file); val said = ArrayList<Int>()
    val port = server(page("302 Found\r\nLocation: /suite", ByteArray(0)), page("200 OK", file), page("200 OK", file), page("200 OK", file.copyOf(1000), file.size), page("404 Not Found", ByteArray(0)), page("302 Found\r\nLocation: https://exemple.fr/x", ByteArray(0)))
    val may = { u: URI, _: Boolean -> u.host == "127.0.0.1" }; val url = "http://127.0.0.1:$port/Todo-Mana.apk"
    val out = MiseAJour.download(context, url, file.size.toLong(), good, "", may) { said += it }
    assertTrue(out.readBytes().contentEquals(file)); assertEquals(100, said.last()); assertEquals(said.sorted(), said)
    assertEquals("fichier", why { MiseAJour.download(context, url, file.size.toLong(), "0".repeat(64), "", may) {} }); assertFalse(out.exists())
    assertEquals("reseau", why { MiseAJour.download(context, url, file.size.toLong(), good, "", may) {} }); assertFalse(out.exists())
    assertEquals("reseau", why { MiseAJour.download(context, url, file.size.toLong(), good, "", may) {} })
    assertEquals("fichier", why { MiseAJour.download(context, url, file.size.toLong(), good, "", may) {} })
  }
  @Test fun refuseUneAutreApplication() {
    val f = File(File(context.cacheDir, "maj").apply { mkdirs() }, "Todo-Mana.apk"); f.writeText("pas une application")
    assertEquals("fichier", why { MiseAJour.check(context) }); assertFalse(f.exists()); assertEquals("fichier", why { MiseAJour.install(context) })
  }
  @Test fun seuleLInstallationEnCoursCompte() {
    val said = ArrayList<String>(); MiseAJour.heard = { said += it }; val keep = context.getSharedPreferences("ecran", Context.MODE_PRIVATE); keep.edit().putInt("installation", 7).putBoolean("maj", true).commit()
    fun tell(id: Int, status: Int) = MiseAJour.answer(context, Intent().putExtra(PackageInstaller.EXTRA_SESSION_ID, id).putExtra(PackageInstaller.EXTRA_STATUS, status))
    tell(6, PackageInstaller.STATUS_FAILURE_ABORTED); assertEquals(emptyList<String>(), said); assertTrue(keep.getBoolean("maj", false))
    tell(7, PackageInstaller.STATUS_FAILURE_ABORTED); assertEquals(listOf("annulee"), said); assertFalse(keep.getBoolean("maj", false))
  }
  @Test fun laVerificationNeQuittePasLeSite() {
    val page = Uri.parse("https://todomana.kasup.nc/verification/?cle=x"); fun ok(u: String) = Verification.allowed(Uri.parse(u), page)
    for (u in listOf("https://todomana.kasup.nc/a.js", "https://challenges.cloudflare.com/turnstile/v0/api.js", "data:text/html,x", "blob:https://challenges.cloudflare.com/1")) assertTrue(u, ok(u))
    for (u in listOf("https://exemple.fr/", "http://todomana.kasup.nc/", "wss://exemple.fr/", "https://challenges.cloudflare.com.exemple.fr/")) assertFalse(u, ok(u))
  }
}
