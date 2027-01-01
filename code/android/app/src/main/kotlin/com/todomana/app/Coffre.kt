package com.todomana.app

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Ce qui permet de rester connecté au compte, chiffré avec une clé que le téléphone garde et ne donne jamais. */
class Coffre(context: Context) {
  private val prefs = context.getSharedPreferences("coffre", Context.MODE_PRIVATE)
  private fun key(): SecretKey {
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (store.getKey(NAME, null) as? SecretKey)?.let { return it }
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
      init(KeyGenParameterSpec.Builder(NAME, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build()); generateKey()
    }
  }
  fun put(name: String, value: String) {
    if (value.isEmpty()) { prefs.edit().remove(name).commit(); return }
    val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
    prefs.edit().putString(name, Base64.encodeToString(c.iv + c.doFinal(value.toByteArray()), Base64.NO_WRAP)).commit()
  }
  /** Vide si rien n'est gardé, ou si la clé a disparu : la personne se reconnecte alors. */
  fun get(name: String): String = runCatching {
    val all = Base64.decode(prefs.getString(name, null) ?: return "", Base64.NO_WRAP)
    Cipher.getInstance("AES/GCM/NoPadding").run { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, all, 0, 12)); String(doFinal(all, 12, all.size - 12)) }
  }.getOrDefault("")
  private companion object { const val NAME = "todomana" }
}
