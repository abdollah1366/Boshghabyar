package ir.boshghabyar.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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

private val ACTIVITIES = linkedMapOf(
    "sedentary" to "کم‌تحرک (کار اداری)",
    "light" to "فعالیت سبک (۱ تا ۳ روز در هفته)",
    "moderate" to "فعالیت متوسط (۳ تا ۵ روز در هفته)",
    "active" to "فعالیت زیاد (۶ تا ۷ روز در هفته)",
    "very-active" to "فعالیت خیلی زیاد",
)
private val GOALS = linkedMapOf(
    "weight-loss" to "کاهش وزن",
    "balance" to "ثبات وزن",
    "weight-gain" to "افزایش وزن",
    "muscle-gain" to "عضله‌سازی",
)

@Composable
private fun IntakeDropdown(label: String, options: Map<String, String>, selected: String, onSelect: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        AppButton(options[selected] ?: label, onClick = { open = true }, variant = ButtonVariant.Secondary)
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            options.forEach { (k, v) ->
                DropdownMenuItem(text = { Text(v) }, onClick = { onSelect(k); open = false })
            }
        }
    }
}

@Composable
fun IntakeScreen(app: AppState) {
    val api = app.api
    val scope = rememberCoroutineScope()
    val user = app.user
    var sex by remember { mutableStateOf(user?.sex ?: "male") }
    var age by remember { mutableStateOf((user?.age ?: 30).toString()) }
    var heightCm by remember { mutableStateOf((user?.heightCm ?: 175).toString()) }
    var weightKg by remember { mutableStateOf((user?.weightKg ?: 75).toString()) }
    var activity by remember { mutableStateOf(user?.activityLevel ?: "sedentary") }
    var goal by remember { mutableStateOf(user?.goal?.goalType ?: "balance") }
    var glucose by remember { mutableStateOf("") }
    var hba1c by remember { mutableStateOf("") }
    var rec by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        ScreenHeader("پروفایل پیش‌فرض مراجع", "با قد، وزن، سن و قند خون، انرژی مناسب هدف‌تان محاسبه می‌شود")

        AppCard {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(Modifier.weight(1f)) {
                    IntakeDropdown("جنسیت", mapOf("male" to "مرد", "female" to "زن"), sex) { sex = it }
                }
                Box(Modifier.weight(1f)) { PersianField("سن", age, { age = toLatin(it) }, numeric = true) }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(Modifier.weight(1f)) { PersianField("قد (cm)", heightCm, { heightCm = toLatin(it) }, numeric = true) }
                Box(Modifier.weight(1f)) { PersianField("وزن (kg)", weightKg, { weightKg = toLatin(it) }, numeric = true) }
            }
            Text("میزان فعالیت:", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            IntakeDropdown("فعالیت", ACTIVITIES, activity) { activity = it }
            Spacer(Modifier.height(8.dp))
            Text("هدف:", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            IntakeDropdown("هدف", GOALS, goal) { goal = it }
            PersianField("قند خون ناشتا (اختیاری)", glucose, { glucose = toLatin(it) }, numeric = true)
            PersianField("HbA1c ٪ (اختیاری)", hba1c, { hba1c = toLatin(it) }, numeric = true)
            ErrorText(error)
            AppButton("محاسبه و ذخیرهٔ پروفایل", onClick = {
                scope.launch {
                    busy = true
                    error = null
                    val body = JSONObject()
                        .put("sex", sex)
                        .put("age", age.toIntOrNull() ?: 30)
                        .put("heightCm", heightCm.toIntOrNull() ?: 175)
                        .put("weightKg", weightKg.toDoubleOrNull() ?: 75.0)
                        .put("activity", activity)
                        .put("goal", goal)
                        .put("apply", true)
                    glucose.toDoubleOrNull()?.let { body.put("fastingGlucose", it) }
                    hba1c.toDoubleOrNull()?.let { body.put("hba1c", it) }
                    apiResult { api.post("/api/me/recommended-profile", body) }
                        .onSuccess { res ->
                            rec = res.optJSONObject("recommendation")
                            app.refreshUser()
                            app.notify(scope, "پروفایل و هدف انرژی ذخیره شد")
                        }
                        .onFailure { error = ApiClient.message(it) }
                    busy = false
                }
            }, loading = busy)
        }

        rec?.let { r ->
            AppCard {
                SectionTitle("نتیجه")
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    Column {
                        Text("BMI", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("${faNumber(r.optDouble("bmi"))} (${r.optString("bmiCategoryFa")})", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    }
                    Column {
                        Text("BMR / TDEE", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("${faNumber(r.optInt("bmr"))} / ${faNumber(r.optInt("tdee"))}", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    }
                }
                Spacer(Modifier.height(8.dp))
                Text("هدف انرژی: ${faNumber(r.optInt("calorieTarget"))} کیلوکالری در روز", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                Text(
                    "پروتئین ${faNumber(r.optInt("proteinTarget"))}g · کربوهیدرات ${faNumber(r.optInt("carbsTarget"))}g · چربی ${faNumber(r.optInt("fatTarget"))}g · فیبر ${faNumber(r.optInt("fiberTarget"))}g",
                    style = MaterialTheme.typography.bodyMedium,
                )
                val notes = r.optJSONArray("notesFa")
                notes?.let {
                    for (i in 0 until it.length()) {
                        Text("• " + it.optString(i), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }
}
