package ir.boshghabyar.app

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.json.JSONObject

private data class ChatThread(val userId: String, val name: String, val role: String, val lastBody: String, val unread: Int)
private data class ChatMessage(val id: String, val senderId: String, val body: String, val createdAt: String, val attachmentPath: String?, val attachmentName: String?, val attachmentKind: String?)

@Composable
fun MessagesScreen(app: AppState) {
    val api = app.api
    val scope = rememberCoroutineScope()
    var threads by remember { mutableStateOf<List<ChatThread>>(emptyList()) }
    var notifications by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var withId by remember { mutableStateOf<String?>(null) }
    var otherName by remember { mutableStateOf("") }
    var messages by remember { mutableStateOf<List<ChatMessage>>(emptyList()) }
    var body by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var prescriptions by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var loaded by remember { mutableStateOf(false) }
    val context = androidx.compose.ui.platform.LocalContext.current

    fun loadThreads() {
        scope.launch {
            apiResult { api.get("/api/messages/threads") }
                .onSuccess { res ->
                    val arr = res.optJSONArray("threads")
                    val list = mutableListOf<ChatThread>()
                    arr?.let {
                        for (i in 0 until it.length()) {
                            val o = it.optJSONObject(i)
                            list.add(ChatThread(o.optString("userId"), o.optString("name"), o.optString("role"), o.optString("lastBody"), o.optInt("unread")))
                        }
                    }
                    threads = list
                    loaded = true
                }
                .onFailure { error = ApiClient.message(it); loaded = true }
            apiResult { api.get("/api/notifications") }
                .onSuccess { res ->
                    val arr = res.optJSONArray("notifications")
                    val list = mutableListOf<JSONObject>()
                    arr?.let { for (i in 0 until it.length()) list.add(it.optJSONObject(i)) }
                    notifications = list
                }
        }
    }

    fun openThread(id: String) {
        withId = id
        scope.launch {
            apiResult { api.get("/api/messages/with/$id") }
                .onSuccess { res ->
                    otherName = res.optJSONObject("other")?.optString("name").orEmpty()
                    val arr = res.optJSONArray("messages")
                    val list = mutableListOf<ChatMessage>()
                    arr?.let {
                        for (i in 0 until it.length()) {
                            val o = it.optJSONObject(i)
                            list.add(ChatMessage(o.optString("id"), o.optString("senderId"), o.optString("body"), o.optString("createdAt"), o.optJSONObject("attachment")?.optString("path"), o.optJSONObject("attachment")?.optString("name"), o.optJSONObject("attachment")?.optString("kind")))
                        }
                    }
                    messages = list
                    loadThreads()
                }
                .onFailure { error = ApiClient.message(it) }
        }
    }

    val pickFile = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null && withId != null) {
            scope.launch {
                try {
                    val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                    if (bytes != null) {
                        if (bytes.size >= 3 * 1024 * 1024) { error = "حجم فایل باید کمتر از ۳ مگابایت باشد"; return@launch }
                        val mime = context.contentResolver.getType(uri) ?: "application/octet-stream"
                        val name = uri.lastPathSegment?.substringAfterLast('/') ?: "file"
                        apiResult {
                            api.postBytes(
                                "/api/messages/with/$withId/attachment", bytes, mime,
                                mapOf(
                                    "x-file-name" to android.util.Base64.encodeToString(name.toByteArray(Charsets.UTF_8), android.util.Base64.NO_WRAP),
                                    "x-mime" to mime,
                                    "x-body" to android.util.Base64.encodeToString(body.trim().toByteArray(Charsets.UTF_8), android.util.Base64.NO_WRAP),
                                ),
                            )
                        }.onSuccess { body = ""; openThread(withId!!) }.onFailure { error = ApiClient.message(it) }
                    }
                } catch (e: Exception) { error = "خواندن فایل ناموفق بود" }
            }
        }
    }

    LaunchedEffect(Unit) {
        loadThreads()
        apiResult { api.post("/api/notifications/read", JSONObject()) }
        apiResult { api.get("/api/me/prescriptions") }.onSuccess { res -> val arr = res.optJSONArray("prescriptions"); val list = mutableListOf<JSONObject>(); arr?.let { for (i in 0 until it.length()) list.add(it.optJSONObject(i)) }; prescriptions = list }
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        ScreenHeader("پیام‌ها 💬", "گفت‌وگوی مستقیم متخصص و مراجع + اعلان‌ها")
        ErrorText(error)

        if (withId == null) {
            prescriptions.filter { it.optString("status") == "pending" }.forEach { p ->
                AppCard {
                    SectionTitle("هدف جدید از متخصص", "با تأیید خودتان در برنامه و اهداف اعمال می‌شود")
                    val parts = mutableListOf<String>()
                    if (!p.isNull("calorieTarget")) parts.add("کالری ${faNumber(p.optInt("calorieTarget"))}")
                    if (!p.isNull("proteinTarget")) parts.add("پروتئین ${faNumber(p.optInt("proteinTarget"))}g")
                    if (!p.isNull("dailyBudgetIRR")) parts.add("بودجه ${faNumber(p.optInt("dailyBudgetIRR"))} تومان")
                    if (parts.isNotEmpty()) Text(parts.joinToString(" · "), style = MaterialTheme.typography.bodyMedium)
                    if (p.optString("note").isNotBlank()) Text(p.optString("note"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box(Modifier.weight(1f)) {
                            AppButton("تأیید و اعمال", onClick = {
                                scope.launch {
                                    apiResult { api.post("/api/me/prescriptions/${p.optString("id")}/accept", JSONObject()) }
                                        .onSuccess { app.refreshUser(); app.notify(scope, "هدف پزشک اعمال شد") }
                                        .onFailure { error = ApiClient.message(it) }
                                }
                            })
                        }
                        Box(Modifier.weight(1f)) {
                            AppButton("رد", onClick = {
                                scope.launch { apiResult { api.post("/api/me/prescriptions/${p.optString("id")}/reject", JSONObject()) } }
                            }, variant = ButtonVariant.Secondary)
                        }
                    }
                }
            }
            if (notifications.isNotEmpty()) {
                AppCard {
                    SectionTitle("اعلان‌ها")
                    notifications.take(10).forEach { n ->
                        Column(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                            Text(n.optString("title"), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                            if (n.optString("body").isNotBlank()) Text(n.optString("body"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            AppCard {
                SectionTitle("گفت‌وگوها")
                if (!loaded) LoadingText()
                if (loaded && threads.isEmpty()) {
                    Text("هنوز گفت‌وگویی ندارید. از صفحهٔ متخصصان به یک متخصص وصل شوید.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                threads.forEach { t ->
                    Surface(onClick = { openThread(t.userId) }, color = MaterialTheme.colorScheme.surface, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                        Column(Modifier.padding(12.dp)) {
                            Row(horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                                Text(t.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                if (t.unread > 0) Text("${faNumber(t.unread)} جدید", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                            }
                            Text(if (t.lastBody.isBlank() || t.lastBody == "null") "گفت‌وگو را شروع کنید…" else t.lastBody, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                        }
                    }
                }
            }
        } else {
            AppCard {
                SectionTitle(otherName)
                AppButton("بازگشت به فهرست", onClick = { withId = null; messages = emptyList() }, variant = ButtonVariant.Secondary)
                Spacer(Modifier.height(8.dp))
                if (messages.isEmpty()) Text("پیامی نیست؛ اولین پیام را بنویسید.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                messages.forEach { m ->
                    val mine = m.senderId != withId
                    Surface(
                        color = if (mine) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
                    ) {
                        Column(Modifier.padding(10.dp)) {
                            Text(m.body, style = MaterialTheme.typography.bodyMedium)
                            if (!m.attachmentPath.isNullOrBlank()) Text("📎 " + (m.attachmentName ?: "پیوست"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                            Text(if (mine) "شما" else otherName, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            AppCard {
                PersianField("پیام", body, { body = it }, placeholder = "پیام بنویسید…")
                AppButton("ارسال تصویر/فایل (<۳MB)", onClick = { pickFile.launch(arrayOf("*/*")) }, variant = ButtonVariant.Outline)
                AppButton("ارسال پیام", onClick = {
                    if (body.isBlank()) return@AppButton
                    scope.launch {
                        busy = true
                        apiResult { api.post("/api/messages/with/$withId", JSONObject().put("body", body.trim())) }
                            .onSuccess {
                                body = ""
                                openThread(withId!!)
                            }
                            .onFailure { error = ApiClient.message(it) }
                        busy = false
                    }
                }, loading = busy, enabled = body.isNotBlank())
            }
        }
    }
}
