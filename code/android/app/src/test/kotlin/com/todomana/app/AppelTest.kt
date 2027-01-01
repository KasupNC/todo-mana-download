package com.todomana.app

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.net.InetAddress
import java.net.ServerSocket
import java.net.URI
import kotlin.concurrent.thread

@RunWith(RobolectricTestRunner::class)
class AppelTest {
  @Test fun seulementLesFonctionsEnLigne() {
    fun ok(u: String) = Appel.allowed(URI(u))
    assertTrue(ok("https://abc.supabase.co/functions/v1/support"))
    for (u in listOf("http://abc.supabase.co/functions/v1/support", "https://abc.supabase.co/rest/v1/tasks", "https://abc.supabase.co/functions/v1/../../rest/v1/tasks", "https://exemple.fr/functions/v1/support", "https://abc.supabase.co.exemple.fr/functions/v1/x", "https://abc.supabase.co@exemple.fr/functions/v1/x")) assertTrue(u, !ok(u))
  }
  @Test fun demandeEtRefusLus() {
    var asked = ""
    val s = ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))
    thread(isDaemon = true) { s.accept().use { c -> val r = c.getInputStream().bufferedReader(); val head = generateSequence { r.readLine()?.ifEmpty { null } }.toList(); val n = head.first { it.startsWith("Content-Length", true) }.substringAfter(':').trim().toInt(); val b = CharArray(n); r.read(b); asked = head.first() + " | " + head.first { it.startsWith("apikey", true) } + " | " + String(b)
      c.getOutputStream().write("HTTP/1.1 429 X\r\nContent-Type: application/json\r\nContent-Length: 17\r\nConnection: close\r\n\r\n{\"error\":\"trop\"} ".toByteArray()) } }
    val a = Appel.send("http://127.0.0.1:${s.localPort}/functions/v1/support", "POST", JSONObject().put("apikey", "cle"), "{\"action\":\"lire\"}") { true }
    assertEquals(429, a.status); assertEquals("{\"error\":\"trop\"}", a.body.trim()); assertEquals("POST /functions/v1/support HTTP/1.1 | apikey: cle | {\"action\":\"lire\"}", asked)
  }
}
