package com.todomana.app

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals

val app: Application get() = ApplicationProvider.getApplicationContext()
fun ops(vararg o: JSONObject) = JSONArray(o.toList())
fun put(table: String, id: String, vararg set: Pair<String, Any?>) = Regles.op(table, id, set.toMap())
fun drop(table: String, id: String) = Regles.op(table, id, null)

/** Même contenu, quel que soit l'ordre des clés, et que les nombres soient écrits 1 ou 1.0. */
fun plain(v: Any?): Any? = when (v) {
  null, JSONObject.NULL -> null
  is JSONObject -> v.keys().asSequence().associateWith { plain(v.get(it)) }.toSortedMap()
  is JSONArray -> (0 until v.length()).map { plain(v.get(it)) }
  is Number -> v.toDouble()
  is Map<*, *> -> v.entries.associate { it.key.toString() to plain(it.value) }.toSortedMap()
  is Iterable<*> -> v.map(::plain)
  else -> v
}
fun same(why: String, expected: Any?, actual: Any?) = assertEquals(why, plain(expected), plain(actual))
/** Attend un travail fait hors de l'écran. */
fun until(why: String, f: () -> Boolean) { repeat(300) { if (f()) return; Thread.sleep(10) }; throw AssertionError(why) }
