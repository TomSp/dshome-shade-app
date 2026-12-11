package berlin.spengler.dshome.shade.dss

import android.util.Log
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.Socket
import java.net.SocketTimeoutException
import java.net.URI
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLException
import javax.net.ssl.SSLSocket
import javax.net.ssl.X509TrustManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private const val LOG_TAG = "DshomeDss"
private const val LOGIN_PATH = "/json/system/login"
private const val DEVICE_SCENE_PATH = "/json/device/callScene"
private const val DSS_PORT = 8080
private const val CONNECT_TIMEOUT_MS = 5_000
private const val READ_TIMEOUT_MS = 7_000
private const val AUTH_RESPONSE_LIMIT = 8 * 1024
private const val STRUCTURE_RESPONSE_LIMIT = 8 * 1024 * 1024

class DssModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DshomeDss")

    OnCreate {
      Log.i(LOG_TAG, "DSS native module loaded")
    }

    Function("logRegistrationSkipped") { reason: String ->
      val detail = when (reason) {
        "no-address" -> "no address configured"
        "certificate-declined" -> "certificate declined"
        "saved-token" -> "using saved application token"
        else -> return@Function
      }
      Log.i(LOG_TAG, "Skipping DSS registration: $detail")
    }

    AsyncFunction("probeCertificate") Coroutine { address: String ->
      withContext(Dispatchers.IO) { probeCertificate(address) }
    }

    AsyncFunction("requestToken") Coroutine { url: String, fingerprint: String ->
      withContext(Dispatchers.IO) {
        getJson(url, fingerprint, "/json/system/requestApplicationToken")
      }
    }

    AsyncFunction("requestLogin") Coroutine { url: String, fingerprint: String ->
      withContext(Dispatchers.IO) { getJson(url, fingerprint, LOGIN_PATH) }
    }

    Function("logLoginResponse") { status: Int, summary: String ->
      Log.i(LOG_TAG, "DSS login response HTTP $status $summary")
    }

    AsyncFunction("requestEnableToken") Coroutine { url: String, fingerprint: String ->
      withContext(Dispatchers.IO) { getJson(url, fingerprint, "/json/system/enableToken") }
    }

    AsyncFunction("requestApplicationLogin") Coroutine { url: String, fingerprint: String ->
      withContext(Dispatchers.IO) { getJson(url, fingerprint, "/json/system/loginApplication") }
    }

    AsyncFunction("requestApartmentStructure") Coroutine { url: String, fingerprint: String ->
      withContext(Dispatchers.IO) {
        getJson(url, fingerprint, "/json/apartment/getStructure", STRUCTURE_RESPONSE_LIMIT)
      }
    }

    AsyncFunction("requestDeviceScene") Coroutine { url: String, fingerprint: String ->
      withContext(Dispatchers.IO) { getJson(url, fingerprint, DEVICE_SCENE_PATH) }
    }

    AsyncFunction("requestEvents") Coroutine { url: String, fingerprint: String ->
      withContext(Dispatchers.IO) {
        getJson(url, fingerprint, "/json/property/query", STRUCTURE_RESPONSE_LIMIT)
      }
    }

    AsyncFunction("requestRaiseEvent") Coroutine { url: String, fingerprint: String ->
      withContext(Dispatchers.IO) { getJson(url, fingerprint, "/json/event/raise") }
    }

    AsyncFunction("hasToken") { server: String ->
      tokenStore().hasToken(server)
    }

    AsyncFunction("getApplicationToken") { server: String ->
      tokenStore().getToken(server)
    }

    AsyncFunction("storeToken") { server: String, token: String ->
      tokenStore().storeToken(server, token)
    }

    AsyncFunction("clearToken") {
      tokenStore().clear()
    }
  }

  private fun tokenStore() = TokenStore(appContext.applicationContext)

  private fun probeCertificate(address: String): String = withNetworkErrors {
    val octets = address.split(".")
    require(octets.size == 4)
    val bytes = octets.map {
      val value = it.toInt()
      require(value in 0..255 && value.toString() == it)
      value.toByte()
    }.toByteArray()
    val host = InetAddress.getByAddress(bytes)
    val probe = CertificateProbe()
    val factory = SSLContext.getInstance("TLS").apply {
      init(null, arrayOf(probe), null)
    }.socketFactory

    Log.i(LOG_TAG, "Looking up DSS TLS certificate fingerprint on port $DSS_PORT")
    Socket(Proxy.NO_PROXY).use { socket ->
      socket.connect(InetSocketAddress(host, DSS_PORT), CONNECT_TIMEOUT_MS)
      (factory.createSocket(socket, address, DSS_PORT, true) as SSLSocket).use { tls ->
        tls.soTimeout = READ_TIMEOUT_MS
        try {
          tls.startHandshake()
        } catch (error: SSLException) {
          return@withNetworkErrors probe.fingerprint ?: throw error
        }
        throw SSLException("Certificate discovery must stop before completing the handshake.")
      }
    }
  }

  private fun getJson(
    url: String,
    fingerprint: String,
    path: String,
    responseLimit: Int = AUTH_RESPONSE_LIMIT
  ): Map<String, Any> = withNetworkErrors {
    val endpoint = URI(url)
    require(
      endpoint.scheme == "https" && endpoint.port == DSS_PORT &&
        endpoint.host?.matches(Regex("[0-9]{1,3}(\\.[0-9]{1,3}){3}")) == true &&
        endpoint.userInfo == null && endpoint.rawFragment == null &&
        endpoint.rawPath == path
    )

    val connection = endpoint.toURL().openConnection(Proxy.NO_PROXY) as HttpsURLConnection
    try {
      connection.instanceFollowRedirects = false
      connection.useCaches = false
      connection.connectTimeout = CONNECT_TIMEOUT_MS
      connection.readTimeout = READ_TIMEOUT_MS
      connection.setRequestProperty("Accept", "application/json")
      val pin = CertificatePin(fingerprint)
      connection.sslSocketFactory = SSLContext.getInstance("TLS").apply {
        init(null, arrayOf(pin), null)
      }.socketFactory
      // The approved fingerprint identifies the server even when its certificate has no IP SAN.
      connection.setHostnameVerifier { _, session ->
        try {
          pin.matches(session.peerCertificates.firstOrNull() as? X509Certificate)
        } catch (_: SSLException) {
          false
        }
      }

      val logSuffix = when (path) {
        LOGIN_PATH -> " (parameters: user, password)"
        DEVICE_SCENE_PATH -> deviceSceneLogQuery(endpoint.rawQuery)
        else -> ""
      }
      Log.i(LOG_TAG, "GET ${endpoint.rawPath}$logSuffix")
      val status = connection.responseCode
      val body = if (status in 200..299) {
        connection.inputStream.use { readBody(it, responseLimit) }
          ?: throw CodedException("ERR_DSS_RESPONSE", "The DSS response is too large.", null)
      } else {
        // The status remains useful even if the server does not send a readable error body.
        try {
          val stream = if (status >= 400) connection.errorStream else connection.inputStream
          stream?.use { readBody(it, AUTH_RESPONSE_LIMIT) }.orEmpty()
        } catch (_: IOException) {
          ""
        }
      }
      mapOf("status" to status, "body" to body)
    } finally {
      connection.disconnect()
    }
  }

  private fun readBody(input: InputStream, limit: Int): String? {
    val output = ByteArrayOutputStream()
    val buffer = ByteArray(1024)
    while (true) {
      val count = input.read(buffer)
      if (count < 0) return output.toString(Charsets.UTF_8.name())
      if (output.size() + count > limit) return null
      output.write(buffer, 0, count)
    }
  }
}

internal fun deviceSceneLogQuery(rawQuery: String?): String {
  val parameters = rawQuery.orEmpty().split('&').mapNotNull { parameter ->
    when (parameter.substringBefore('=')) {
      "dsuid", "sceneNumber", "force" -> parameter
      "token" -> "token=[redacted]"
      else -> null
    }
  }
  return if (parameters.isEmpty()) "" else parameters.joinToString("&", prefix = "?")
}

private fun <T> withNetworkErrors(request: () -> T): T {
  try {
    return request()
  } catch (_: SSLException) {
    throw CodedException("ERR_DSS_TLS", "Could not verify the DSS certificate.", null)
  } catch (_: SocketTimeoutException) {
    throw CodedException("ERR_DSS_TIMEOUT", "The DSS request timed out.", null)
  } catch (_: IOException) {
    throw CodedException("ERR_DSS_NETWORK", "Could not reach the DSS.", null)
  }
}

private fun sha256(certificate: X509Certificate): ByteArray =
  MessageDigest.getInstance("SHA-256").digest(certificate.encoded)

private abstract class DssTrustManager : X509TrustManager {
  override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) {
    throw CertificateException("This trust manager verifies DSS servers only.")
  }

  override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
}

private class CertificateProbe : DssTrustManager() {
  var fingerprint: String? = null
    private set

  override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
    val leaf = chain?.firstOrNull() ?: throw CertificateException("The DSS did not present a certificate.")
    leaf.checkValidity()
    fingerprint = sha256(leaf).joinToString("") { "%02x".format(it.toInt() and 0xff) }
    throw CertificateException("The DSS certificate has not been approved.")
  }
}

private class CertificatePin(fingerprint: String) : DssTrustManager() {
  init {
    require(fingerprint.matches(Regex("[0-9a-f]{64}")))
  }

  private val expected = fingerprint.chunked(2).map { it.toInt(16).toByte() }.toByteArray()

  fun matches(certificate: X509Certificate?): Boolean {
    if (certificate == null) return false
    return MessageDigest.isEqual(expected, sha256(certificate))
  }

  override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
    val leaf = chain?.firstOrNull()
    if (leaf == null || !matches(leaf)) {
      throw CertificateException("The DSS certificate fingerprint does not match.")
    }
    leaf.checkValidity()
  }
}
