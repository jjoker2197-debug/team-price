package com.teamprice.app

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** The phone's messages say the same as the app, with the exact money. */
class SentencesTest {
    private val web = File(System.getProperty("web")!!)
    private val js = File(web, "js/news.js").readText()
    private val english = Sentences(js, null)
    private val hindi = Sentences(js, File(web, "i18n/hi.json").readText())

    private fun row(kind: String, data: String, currency: String = "INR", exp: Int = 2) =
        JSONObject().put("kind", kind).put("data", JSONObject(data)).put("currency", currency).put("exp", exp)

    @Test
    fun saysWhatHappened() {
        assertEquals("Booked. You pay ₹520.50. Your code is in the app.", english.of(row("booked", """{"pay":52050}""")))
        assertEquals("Asha joined your team. You are 7 now.", english.of(row("joined", """{"name":"Asha","people":7}""")))
        assertNull(english.of(row("something_newer", "{}")))
    }

    @Test
    fun saysItInHindi() {
        val said = hindi.of(row("booked", """{"pay":52050}"""))!!
        assertTrue(said, said.contains("₹520.50") && !said.contains("Booked"))
    }

    @Test
    fun moneyIsExact() {
        assertEquals("₹1,00,000", Sentences.money(10_000_000, "INR", 2))
        assertEquals("₹1,23,45,678.90", Sentences.money(1_234_567_890, "INR", 2))
        assertEquals("₹999", Sentences.money(99_900, "INR", 2))
        assertEquals("₹0.05", Sentences.money(5, "INR", 2))
        assertEquals("¥1,234", Sentences.money(1234, "JPY", 0))
        assertEquals("KWD 9.300", Sentences.money(9300, "KWD", 3))
        assertEquals("$1,234.56", Sentences.money(123456, "USD", 2))
    }
}
