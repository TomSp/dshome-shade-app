package berlin.spengler.dshome.shade.dss

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import java.io.File
import java.io.FileNotFoundException
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal class TokenStore(context: Context) {
  private val file = AtomicFile(File(context.noBackupFilesDir, "dss-token"))

  fun hasToken(server: String): Boolean = getToken(server) != null

  fun getToken(server: String): String? {
    val encrypted = try {
      file.readFully()
    } catch (_: FileNotFoundException) {
      return null
    }
    if (encrypted.size <= IV_BYTES) return null
    val key = keyStore().getKey(KEY_ALIAS, null) as? SecretKey ?: return null
    return try {
      val cipher = Cipher.getInstance(CIPHER)
      val iv = GCMParameterSpec(TAG_BITS, encrypted, 0, IV_BYTES)
      cipher.init(Cipher.DECRYPT_MODE, key, iv)
      cipher.updateAAD(server.toByteArray())
      cipher.doFinal(encrypted, IV_BYTES, encrypted.size - IV_BYTES)
        .toString(Charsets.UTF_8)
        .takeIf { it.isNotEmpty() }
    } catch (_: GeneralSecurityException) {
      null
    }
  }

  fun storeToken(server: String, token: String) {
    val key = keyStore().getKey(KEY_ALIAS, null) as? SecretKey ?: createKey()
    val cipher = Cipher.getInstance(CIPHER)
    cipher.init(Cipher.ENCRYPT_MODE, key)
    cipher.updateAAD(server.toByteArray())
    val encrypted = cipher.iv + cipher.doFinal(token.toByteArray())

    val stream = file.startWrite()
    try {
      stream.write(encrypted)
      file.finishWrite(stream)
    } catch (error: Exception) {
      file.failWrite(stream)
      throw error
    }
  }

  fun clear() {
    // Deleting the key also invalidates any leftover ciphertext if file deletion fails.
    keyStore().deleteEntry(KEY_ALIAS)
    file.delete()
  }

  private fun createKey(): SecretKey {
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, PROVIDER)
    generator.init(
      KeyGenParameterSpec.Builder(
        KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
      )
        .setKeySize(256)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .build()
    )
    return generator.generateKey()
  }

  private fun keyStore() = KeyStore.getInstance(PROVIDER).apply { load(null) }

  companion object {
    private const val PROVIDER = "AndroidKeyStore"
    private const val KEY_ALIAS = "dshome-dss-token"
    private const val CIPHER = "AES/GCM/NoPadding"
    private const val IV_BYTES = 12
    private const val TAG_BITS = 128
  }
}
