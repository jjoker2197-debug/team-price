package com.teamprice.app

import android.graphics.Bitmap
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Runs on a phone or emulator: the page opens inside the app, talks to it, and the tools work without the server. */
@RunWith(AndroidJUnit4::class)
class AppTest {
    private val inst = InstrumentationRegistry.getInstrumentation()

    @Test
    fun screensOpenAndReachThePhone() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            waitFor(scenario, "!!document.querySelector('#q')", "true")
            assertEquals("true", ask(scenario, "typeof window.TeamPriceNative.postMessage === 'function'"))
            waitFor(scenario, "!!document.querySelector('[data-do=mic]')", "true")
            Thread.sleep(3000)
            picture("1-home")
            ask(scenario, "location.hash='tools'")
            waitFor(scenario, "document.querySelectorAll('.toolgrid a').length > 4", "true")
            picture("2-tools")
            ask(scenario, "location.hash='list/grocery'")
            waitFor(scenario, "document.querySelectorAll('[data-do=pick]').length > 20", "true")
            Thread.sleep(2500)
            picture("3-groceries")
            ask(scenario, "location.hash='how'")
            waitFor(scenario, "!!document.querySelector('video')", "true")
            Thread.sleep(2500)
            picture("4-how")
            assertEquals("true", ask(scenario, "window.tpBack()"))   // the Back button goes back
            ask(scenario, "location.hash=''")
            waitFor(scenario, "!!document.querySelector('#q')", "true")
            assertEquals("false", ask(scenario, "window.tpBack()"))  // and from the first screen leaves the app
        }
    }

    /** Keeps a screenshot where tools/phone-ci.sh collects it. */
    private fun picture(name: String) {
        val folder = File(inst.targetContext.getExternalFilesDir(null), "screens").apply { mkdirs() }
        File(folder, "$name.png").outputStream().use { inst.uiAutomation.takeScreenshot().compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun waitFor(scenario: ActivityScenario<MainActivity>, js: String, wanted: String) {
        var got = ""
        repeat(60) {
            got = ask(scenario, js)
            if (got == wanted) return
            Thread.sleep(500)
        }
        assertEquals(js, wanted, got)
    }

    private fun ask(scenario: ActivityScenario<MainActivity>, js: String): String {
        val done = CountDownLatch(1)
        var answer = ""
        scenario.onActivity { activity -> webIn(activity.window.decorView)!!.evaluateJavascript(js) { answer = it; done.countDown() } }
        done.await(10, TimeUnit.SECONDS)
        return answer
    }

    private fun webIn(view: View): WebView? = when (view) {
        is WebView -> view
        is ViewGroup -> (0 until view.childCount).firstNotNullOfOrNull { webIn(view.getChildAt(it)) }
        else -> null
    }
}
