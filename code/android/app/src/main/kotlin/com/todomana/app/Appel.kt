package com.todomana.app

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URI

/** Les demandes aux fonctions en ligne de Todo Mana, et à elles seules : la page ne peut pas s'en servir pour joindre une autre adresse. */
object Appel {
  class Answer(val status: Int, val type: String, val body: String)
  private const val MAX = 4 * 1024 * 1024

  /** Dans une fabrication de développement, le serveur des essais, sur ce poste. */
  fun allowed(url: URI) = BuildConfig.DEBUG && url.host == "127.0.0.1" || url.scheme == "https" && url.userInfo == null && url.port == -1 && url.host.orEmpty().endsWith(".supabase.co") && url.normalize().path.startsWith("/functions/v1/")
  fun send(url: String, method: String, headers: JSONObject, body: String, open: (URI) -> Boolean = ::allowed): Answer {
    val to = URI(url); require(open(to) && method == "POST") { "Adresse refusée" }
    val c = to.toURL().openConnection() as HttpURLConnection
    try {
      c.requestMethod = method; c.connectTimeout = 15_000; c.readTimeout = 30_000; c.instanceFollowRedirects = false; c.doOutput = true
      for (k in headers.keys()) c.setRequestProperty(k, headers.getString(k))
      c.outputStream.use { it.write(body.toByteArray()) }
      return answer(c)
    } finally { c.disconnect() }
  }
  /** La liste des versions, sur GitHub, sans compte ni nom d'appareil. « key » : celle du dépôt privé des versions d'essai, qui ne suit pas un renvoi vers une autre adresse. */
  fun get(url: String, key: String = ""): Answer {
    val c = URI(url).toURL().openConnection() as HttpURLConnection
    try { c.connectTimeout = 15_000; c.readTimeout = 30_000; c.setRequestProperty("User-Agent", "TodoMana"); c.setRequestProperty("Accept", if (key.isEmpty()) "application/vnd.github+json" else "application/vnd.github.raw+json"); if (key.isNotEmpty()) { c.instanceFollowRedirects = false; c.setRequestProperty("Authorization", "Bearer $key") }; return answer(c) } finally { c.disconnect() }
  }
  private fun answer(c: HttpURLConnection): Answer {
    val status = c.responseCode; val from = if (status >= 400) c.errorStream else c.inputStream
    val bytes = from?.use { s -> val out = java.io.ByteArrayOutputStream(); val part = ByteArray(16 * 1024); while (true) { val n = s.read(part); if (n < 0) break; out.write(part, 0, n); check(out.size() <= MAX) { dit("Réponse trop longue", "The answer is too long", "La respuesta es demasiado larga") } }; out.toByteArray() } ?: ByteArray(0)
    return Answer(status, c.contentType ?: "application/json", String(bytes))
  }
}
