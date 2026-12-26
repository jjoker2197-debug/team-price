package com.teamprice.app

import org.json.JSONObject
import java.math.BigDecimal
import java.util.Currency
import java.util.Locale

/** What a piece of news says: the same sentences as in the web app (web/js/news.js), in the same languages (web/i18n). */
class Sentences(newsJs: String, translations: String?) {
    private val english = LINE.findAll(newsJs).associate { it.groupValues[1] to it.groupValues[2] }
    private val other = translations?.let { JSONObject(it) }

    /** One row of /v1/news as text, or null when this version of the app does not know its kind. */
    fun of(row: JSONObject): String? {
        val sentence = english[row.optString("kind")] ?: return null
        val data = row.optJSONObject("data") ?: JSONObject()
        val currency = row.optString("currency")
        return GAP.replace(other?.optString(sentence)?.takeIf { it.isNotEmpty() } ?: sentence) { gap ->
            val key = gap.groupValues[1]
            when {
                !data.has(key) || data.isNull(key) -> ""
                key == "pay" || key == "total" -> money(data.getLong(key), currency, row.optInt("exp", 2))
                else -> data.get(key).toString()
            }
        }
    }

    companion object {
        private val LINE = Regex("""(\w+):\s*\["((?:[^"\\]|\\.)*)"""")
        private val GAP = Regex("""\{(\w+)\}""")

        /** Whole smallest units to text, without any rounding: 52050 INR is ₹520.50 and 10000000 INR is ₹1,00,000. */
        fun money(minor: Long, currency: String, decimals: Int): String {
            val exact = BigDecimal.valueOf(minor, decimals)
            val digits = (if (exact.stripTrailingZeros().scale() <= 0) exact.setScale(0) else exact).toPlainString()
            val whole = digits.substringBefore('.')
            val groups = if (currency == "INR") listOf(whole.takeLast(3)) + whole.dropLast(3).reversed().chunked(2).map { it.reversed() } // lakh and crore
            else whole.reversed().chunked(3).map { it.reversed() }
            val sign = try {
                Currency.getInstance(currency).getSymbol(if (currency == "INR") Locale("en", "IN") else Locale.US)
            } catch (e: IllegalArgumentException) {
                currency
            }
            return sign + (if (sign.lastOrNull()?.isLetter() == true) " " else "") + groups.reversed().joinToString(",") + digits.substring(whole.length)
        }
    }
}
