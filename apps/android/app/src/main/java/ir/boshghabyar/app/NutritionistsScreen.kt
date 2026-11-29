package ir.boshghabyar.app

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.URL

// استان‌ها و شهرهای مهم (هم‌راستا با packages/core/src/iran.ts)
object IranLocations {
    val provinces: Map<String, List<String>> = linkedMapOf(
        "آذربایجان شرقی" to listOf("تبریز", "مراغه", "مرند", "میانه", "اهر", "بناب", "سراب", "شبستر", "اسکو", "جلفا"),
        "آذربایجان غربی" to listOf("ارومیه", "خوی", "مهاباد", "بوکان", "میاندوآب", "سلماس", "پیرانشهر", "نقده"),
        "اردبیل" to listOf("اردبیل", "پارس‌آباد", "مشگین‌شهر", "خلخال", "گرمی", "بیله‌سوار"),
        "اصفهان" to listOf("اصفهان", "کاشان", "خمینی‌شهر", "نجف‌آباد", "شاهین‌شهر", "فلاورجان", "لنجان", "مبارکه", "آران و بیدگل"),
        "البرز" to listOf("کرج", "فردیس", "کمال‌شهر", "نظرآباد", "هشتگرد", "اشتهارد", "طالقان"),
        "ایلام" to listOf("ایلام", "دهلران", "مهران", "آبدانان", "دره‌شهر", "ایوان"),
        "بوشهر" to listOf("بوشهر", "برازجان", "بندر گناوه", "خورموج", "کنگان", "جم", "دیر"),
        "تهران" to listOf("تهران", "اسلام‌شهر", "ری", "شهریار", "قدس", "ملارد", "پاکدشت", "ورامین", "قرچک", "پردیس", "دماوند", "فیروزکوه"),
        "چهارمحال و بختیاری" to listOf("شهرکرد", "بروجن", "فارسان", "لردگان", "سامان"),
        "خراسان جنوبی" to listOf("بیرجند", "قائن", "فردوس", "طبس", "نهبندان"),
        "خراسان رضوی" to listOf("مشهد", "نیشابور", "سبزوار", "تربت حیدریه", "کاشمر", "قوچان", "گناباد", "تربت جام", "تایباد", "چناران"),
        "خراسان شمالی" to listOf("بجنورد", "شیروان", "اسفراین", "آشخانه", "جاجرم"),
        "خوزستان" to listOf("اهواز", "دزفول", "آبادان", "خرمشهر", "ماهشهر", "اندیمشک", "بهبهان", "شوشتر", "مسجدسلیمان", "ایذه", "رامهرمز"),
        "زنجان" to listOf("زنجان", "ابهر", "خرمدره", "قیدار", "ماه‌نشان"),
        "سمنان" to listOf("سمنان", "شاهرود", "دامغان", "گرمسار", "مهدی‌شهر", "سرخه"),
        "سیستان و بلوچستان" to listOf("زاهدان", "زابل", "چابهار", "ایرانشهر", "سراوان", "خاش", "نیک‌شهر"),
        "فارس" to listOf("شیراز", "مرودشت", "کازرون", "جهرم", "فسا", "داراب", "لار", "آباده", "اقلید", "نی‌ریز"),
        "قزوین" to listOf("قزوین", "الوند", "تاکستان", "آبیک", "بوئین‌زهرا", "اقبالیه"),
        "قم" to listOf("قم", "قنوات", "جعفریه", "کهک", "سلفچگان"),
        "کردستان" to listOf("سنندج", "سقز", "مریوان", "بانه", "قروه", "بیجار", "کامیاران", "دهگلان"),
        "کرمان" to listOf("کرمان", "رفسنجان", "سیرجان", "جیرفت", "بم", "زرند", "بردسیر", "شهربابک", "کهنوج"),
        "کرمانشاه" to listOf("کرمانشاه", "اسلام‌آباد غرب", "هرسین", "کنگاور", "سنقر", "جوانرود", "پاوه", "سرپل ذهاب"),
        "کهگیلویه و بویراحمد" to listOf("یاسوج", "دهدشت", "گچساران", "دوگنبدان", "لیکک"),
        "گلستان" to listOf("گرگان", "گنبد کاووس", "علی‌آباد", "آق‌قلا", "بندر ترکمن", "کردکوی", "مینودشت", "آزادشهر"),
        "گیلان" to listOf("رشت", "انزلی", "لاهیجان", "لنگرود", "آستارا", "تالش", "رودسر", "صومعه‌سرا", "فومن", "شفت", "ماسال"),
        "لرستان" to listOf("خرم‌آباد", "بروجرد", "دورود", "الیگودرز", "کوهدشت", "ازنا", "نورآباد", "الشتر"),
        "مازندران" to listOf("ساری", "بابل", "آمل", "قائم‌شهر", "بهشهر", "تنکابن", "نوشهر", "چالوس", "رامسر", "نکا", "جویبار", "فریدونکنار"),
        "مرکزی" to listOf("اراک", "ساوه", "خمین", "محلات", "دلیجان", "شازند", "آشتیان", "تفرش"),
        "هرمزگان" to listOf("بندرعباس", "میناب", "قشم", "بندر لنگه", "جاسک", "حاجی‌آباد", "رودان", "بستک"),
        "همدان" to listOf("همدان", "ملایر", "نهاوند", "تویسرکان", "اسدآباد", "کبودرآهنگ", "رزن", "فامنین"),
        "یزد" to listOf("یزد", "میبد", "اردکان", "بافق", "مهریز", "ابرکوه", "تفت", "اشکذر"),
    )
}

data class NutritionistItem(
    val id: String,
    val name: String,
    val bio: String,
    val specialties: String,
    val province: String,
    val city: String,
    val priceIRR: Int,
    val avatarEmoji: String,
    val avatarUrl: String?,
    val verified: Boolean,
    val avgRating: Double,
    val ratingCount: Int,
)

@Composable
private fun rememberAvatar(url: String?): Bitmap? {
    val bmp by produceState<Bitmap?>(initialValue = null, url) {
        if (url.isNullOrBlank()) return@produceState
        value = withContext(Dispatchers.IO) {
            runCatching {
                URL(BuildConfig.API_BASE_URL + url).openStream().use { BitmapFactory.decodeStream(it) }
            }.getOrNull()
        }
    }
    return bmp
}

@Composable
private fun LocationDropdown(label: String, value: String, options: List<String>, enabled: Boolean = true, onSelect: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        AppButton(if (value.isBlank()) label else value, onClick = { if (enabled) open = true }, variant = ButtonVariant.Secondary)
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(text = { Text("همه") }, onClick = { onSelect(""); open = false })
            options.forEach { opt ->
                DropdownMenuItem(text = { Text(opt) }, onClick = { onSelect(opt); open = false })
            }
        }
    }
}

@Composable
private fun StarBar(avg: Double, count: Int) {
    val full = kotlin.math.round(avg).toInt().coerceIn(0, 5)
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Text("★".repeat(full) + "☆".repeat(5 - full), color = AppColors.Gold, style = MaterialTheme.typography.bodyMedium)
        Text("${faNumber(avg)} (${faNumber(count)} رأی)", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
fun NutritionistsScreen(app: AppState) {
    val api = app.api
    val scope = rememberCoroutineScope()
    var list by remember { mutableStateOf<List<NutritionistItem>>(emptyList()) }
    var loaded by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var province by remember { mutableStateOf(app.user?.province ?: "") }
    var city by remember { mutableStateOf(app.user?.city ?: "") }
    var connectedId by remember { mutableStateOf<String?>(null) }
    var myRatings by remember { mutableStateOf<Map<String, Int>>(emptyMap()) }
    var busyId by remember { mutableStateOf("") }

    fun load() {
        scope.launch {
            error = null
            val qs = buildString {
                val params = mutableListOf<String>()
                if (province.isNotBlank()) params.add("province=" + java.net.URLEncoder.encode(province, "UTF-8"))
                if (city.isNotBlank()) params.add("city=" + java.net.URLEncoder.encode(city, "UTF-8"))
                if (params.isNotEmpty()) append("?" + params.joinToString("&"))
            }
            apiResult { api.get("/api/nutritionists$qs") }
                .onSuccess { res ->
                    val arr = res.optJSONArray("nutritionists")
                    val items = mutableListOf<NutritionistItem>()
                    arr?.let {
                        for (i in 0 until it.length()) {
                            val o = it.optJSONObject(i)
                            items.add(
                                NutritionistItem(
                                    id = o.optString("id"),
                                    name = o.optString("name"),
                                    bio = o.optString("bio"),
                                    specialties = o.optString("specialties"),
                                    province = o.optString("province"),
                                    city = o.optString("city"),
                                    priceIRR = o.optInt("priceIRR"),
                                    avatarEmoji = o.optString("avatarEmoji", "👩‍⚕️"),
                                    avatarUrl = if (o.isNull("avatarUrl")) null else o.optString("avatarUrl"),
                                    verified = o.optBoolean("verified"),
                                    avgRating = o.optDouble("avgRating"),
                                    ratingCount = o.optInt("ratingCount"),
                                ),
                            )
                        }
                    }
                    list = items
                    loaded = true
                }
                .onFailure { error = ApiClient.message(it); loaded = true }
        }
    }

    LaunchedEffect(province, city) { load() }
    LaunchedEffect(Unit) {
        apiResult { api.get("/api/nutritionist/me/status") }
            .onSuccess { res -> if (res.optBoolean("connected")) connectedId = res.optJSONObject("nutritionist")?.optString("id") }
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        ScreenHeader("متخصصان تغذیه 👩‍⚕️", "استان و شهرتان را انتخاب کنید و با یک دکمه وصل شوید")

        AppCard {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(Modifier.weight(1f)) {
                    LocationDropdown("استان", province, IranLocations.provinces.keys.toList()) { province = it; city = "" }
                }
                Box(Modifier.weight(1f)) {
                    LocationDropdown("شهر", city, IranLocations.provinces[province].orEmpty(), enabled = province.isNotBlank()) { city = it }
                }
            }
        }

        ErrorText(error)
        if (!loaded && error == null) LoadingText()

        list.forEach { n ->
            val connected = connectedId == n.id
            AppCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    val avatarUrl = n.avatarUrl
                    if (!avatarUrl.isNullOrBlank()) {
                        val bmp = rememberAvatar(avatarUrl)
                        if (bmp != null) {
                            Image(bitmap = bmp.asImageBitmap(), contentDescription = n.name, modifier = Modifier.size(64.dp).clip(CircleShape), contentScale = ContentScale.Crop)
                        } else {
                            Text(n.avatarEmoji, style = MaterialTheme.typography.displaySmall)
                        }
                    } else {
                        Text(n.avatarEmoji, style = MaterialTheme.typography.displaySmall)
                    }
                    Column(Modifier.weight(1f)) {
                        Text(n.name + if (n.verified) " ✓" else "", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Text(listOf(n.province, n.city).filter { it.isNotBlank() }.joinToString(" · ").ifBlank { "—" }, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        StarBar(n.avgRating, n.ratingCount)
                    }
                }
                if (n.bio.isNotBlank()) Text(n.bio, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (n.specialties.isNotBlank()) Text("تخصص: ${n.specialties}", style = MaterialTheme.typography.bodySmall)
                if (n.priceIRR > 0) Text("هزینهٔ مشاوره: ${faNumber(n.priceIRR)} تومان", style = MaterialTheme.typography.bodySmall)
                Spacer(Modifier.height(8.dp))
                if (connected) {
                    Surface(color = MaterialTheme.colorScheme.primaryContainer, shape = androidx.compose.foundation.shape.RoundedCornerShape(10.dp)) {
                        Text("متخصص شما", modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp), style = MaterialTheme.typography.labelMedium)
                    }
                    Spacer(Modifier.height(6.dp))
                    Text("نمرهٔ شما به این متخصص:", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                        (1..5).forEach { s ->
                            val active = (myRatings[n.id] ?: 0) >= s
                            TextButton(onClick = {
                                scope.launch {
                                    busyId = n.id
                                    apiResult { api.post("/api/nutritionists/${n.id}/rate", JSONObject().put("stars", s)) }
                                        .onSuccess { res ->
                                            myRatings = myRatings + (n.id to s)
                                            app.notify(scope, "نمرهٔ ${faNumber(s)} ستاره ثبت شد")
                                            val avg = res.optDouble("avgRating")
                                            val cnt = res.optInt("ratingCount")
                                            list = list.map { if (it.id == n.id) it.copy(avgRating = avg, ratingCount = cnt) else it }
                                        }
                                        .onFailure { error = ApiClient.message(it) }
                                    busyId = ""
                                }
                            }, enabled = busyId != n.id) {
                                Text(if (active) "★" else "☆", color = AppColors.Gold, style = MaterialTheme.typography.headlineSmall)
                            }
                        }
                    }
                } else {
                    AppButton("اتصال به متخصص", onClick = {
                        scope.launch {
                            busyId = n.id
                            apiResult { api.post("/api/nutritionists/${n.id}/connect", JSONObject()) }
                                .onSuccess {
                                    connectedId = n.id
                                    app.notify(scope, "به ${n.name} وصل شدید؛ حالا می‌توانید نمره بدهید")
                                    apiResult { api.get("/api/nutritionists/${n.id}/my-rating") }
                                        .onSuccess { r -> if (!r.isNull("myRating")) myRatings = myRatings + (n.id to r.optInt("myRating")) }
                                }
                                .onFailure { error = ApiClient.message(it) }
                            busyId = ""
                        }
                    }, loading = busyId == n.id)
                }
            }
        }

        if (loaded && list.isEmpty() && error == null) {
            AppCard { Text("در این استان/شهر هنوز متخصصی ثبت نشده است. فیلتر را به «همه» تغییر دهید.", style = MaterialTheme.typography.bodyMedium) }
        }
    }
}
