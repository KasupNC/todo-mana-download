package com.todomana.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class) @Config(sdk = [35], application = android.app.Application::class)
class FichiersTest {
  private val f = Fichiers(app)
  @Test fun noms() { assertEquals("plan.pdf", Fichiers.safe("../../plan.pdf")); assertEquals("a_b_.txt", Fichiers.safe("a:b?.txt")); assertEquals("_con.txt", Fichiers.safe("con.txt")); assertEquals("_", Fichiers.safe("...")); assertEquals(120, Fichiers.safe("x".repeat(300)).length) }
  @Test fun nomsTrompeurs() { assertEquals("facturefdp.apk", Fichiers.safe("facture\u202Efdp.apk")); assertEquals("a.pdf", Fichiers.safe("\u2066a\u200F.pdf")) }
  @Test fun applicationJointe() { assertTrue(f.installs(java.io.File("jeu.APK"))); assertTrue(f.installs(java.io.File("jeu.xapk"))); assertFalse(f.installs(java.io.File("jeu.apk.pdf"))) }
  @Test @Config(sdk = [28]) fun copiesDeSecours() {
    val (token, file) = f.stage("avant.todomana"); file.writeText("x"); f.safety(token, "Before sync 2027-01-01 08h00.todomana"); val dir = app.getExternalFilesDir(android.os.Environment.DIRECTORY_DOCUMENTS)!!; java.io.File(dir, "Avant voyage.todomana").writeText("x")
    f.tidy(); assertEquals(2, dir.list()!!.size); f.tidy(System.currentTimeMillis() + 31 * 86_400_000L); assertEquals(listOf("Avant voyage.todomana"), dir.list()!!.toList())
  }
  @Test fun garderPuisNettoyer() {
    val (token, file) = f.stage("plan.txt"); file.writeText("Bonjour"); f.keep(token, "f1", "plan.txt"); assertEquals("Bonjour", f.file("f1", "plan.txt").readText()); assertThrows(IllegalStateException::class.java) { f.staged(token) }
    val (t2, g) = f.stage("b.txt"); g.writeText("x"); f.keep(t2, "f2", "b.txt"); f.clean(setOf("f1")); assertTrue(f.file("f1", "plan.txt").isFile); assertFalse(f.file("f2", "b.txt").exists())
    val (t4, i) = f.stage("d.txt"); i.writeText("x"); f.keep(t4, "f4", "d.txt"); f.drop(listOf("f4", "absent")); assertFalse(f.file("f4", "d.txt").exists()); assertTrue(f.file("f1", "plan.txt").isFile)
    assertThrows(IllegalArgumentException::class.java) { f.drop(listOf("..")) }
    assertThrows(IllegalArgumentException::class.java) { f.file("../f1", "plan.txt") }
    val (t3, h) = f.stage("c.txt"); h.writeText("x"); f.forget(); assertThrows(IllegalStateException::class.java) { f.staged(t3) }
  }
  @Test fun partager() { val (token, file) = f.stage("plan.txt"); file.writeText("x"); f.keep(token, "f1", "plan.txt"); assertEquals("text/plain", f.view(f.file("f1", "plan.txt")).type); assertEquals("content", f.view(f.file("f1", "plan.txt")).data!!.scheme) }
}
