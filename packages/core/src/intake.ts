// محاسبهٔ قطعی پروفایل پیش‌فرض مراجع: BMI، BMR (Mifflin-St Jeor)، انرژی روزانهٔ
// پیشنهادی و درشت‌مغذی‌ها بر اساس هدف (کاهش/افزایش وزن، ثبات، عضله‌سازی).
// هیچ عددی از هوش مصنوعی نمی‌آید؛ همهٔ محاسبات همین‌جا و قابل بازتولید است.
export type Sex = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very-active';
export type IntakeGoal = 'weight-loss' | 'balance' | 'weight-gain' | 'muscle-gain';

export const ACTIVITY_LABELS_FA: Record<ActivityLevel, string> = {
  sedentary: 'کم‌تحرک (کار اداری)',
  light: 'فعالیت سبک (۱ تا ۳ روز ورزش در هفته)',
  moderate: 'فعالیت متوسط (۳ تا ۵ روز در هفته)',
  active: 'فعالیت زیاد (۶ تا ۷ روز در هفته)',
  'very-active': 'فعالیت خیلی زیاد (ورزشکار/کار بدنی)',
};

export const INTAKE_GOAL_LABELS_FA: Record<IntakeGoal, string> = {
  'weight-loss': 'کاهش وزن',
  balance: 'ثبات وزن',
  'weight-gain': 'افزایش وزن',
  'muscle-gain': 'عضله‌سازی',
};

const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  'very-active': 1.9,
};

export interface IntakeInput {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goal: IntakeGoal;
  /** قند خون ناشتا (mg/dL) اختیاری */
  fastingGlucose?: number;
  /** HbA1c (٪) اختیاری */
  hba1c?: number;
}

export interface IntakeRecommendation {
  bmi: number;
  bmiCategoryFa: string;
  bmr: number;
  tdee: number;
  calorieTarget: number;
  proteinTarget: number;
  carbsTarget: number;
  fatTarget: number;
  fiberTarget: number;
  goalType: IntakeGoal;
  notesFa: string[];
}

export function bmiCategoryFa(bmi: number): string {
  if (bmi < 18.5) return 'کمبود وزن';
  if (bmi < 25) return 'وزن نرمال';
  if (bmi < 30) return 'اضافه وزن';
  return 'چاقی';
}

const round10 = (n: number): number => Math.round(n / 10) * 10;
const round1 = (n: number): number => Math.round(n * 10) / 10;

export function computeIntakeRecommendation(input: IntakeInput): IntakeRecommendation {
  const heightM = input.heightCm / 100;
  const bmi = round1(input.weightKg / (heightM * heightM));
  // Mifflin-St Jeor
  const bmr = Math.round(10 * input.weightKg + 6.25 * input.heightCm - 5 * input.age + (input.sex === 'male' ? 5 : -161));
  const tdee = Math.round(bmr * ACTIVITY_FACTOR[input.activity]);

  const diabetic = (input.fastingGlucose !== undefined && input.fastingGlucose >= 126) || (input.hba1c !== undefined && input.hba1c >= 6.5);
  const prediabetic = !diabetic && ((input.fastingGlucose !== undefined && input.fastingGlucose >= 100) || (input.hba1c !== undefined && input.hba1c >= 5.7));

  let calorieTarget = tdee;
  let proteinPerKg = 1.2;
  switch (input.goal) {
    case 'weight-loss':
      calorieTarget = Math.round(tdee * 0.8);
      proteinPerKg = 1.6;
      break;
    case 'weight-gain':
      calorieTarget = Math.round(tdee * 1.15);
      proteinPerKg = 1.4;
      break;
    case 'muscle-gain':
      calorieTarget = Math.round(tdee * 1.1);
      proteinPerKg = 2.0;
      break;
    case 'balance':
      proteinPerKg = 1.2;
      break;
  }
  // کف ایمنی انرژی
  const floor = input.sex === 'male' ? 1500 : 1200;
  calorieTarget = Math.max(floor, Math.min(4500, round10(calorieTarget)));

  const proteinTarget = Math.round(proteinPerKg * input.weightKg);
  const fatTarget = Math.round((calorieTarget * 0.28) / 9);
  const carbsShare = diabetic ? 0.4 : 0.5;
  const carbsTarget = Math.max(0, Math.round((calorieTarget * carbsShare) / 4));
  const fiberTarget = input.sex === 'male' ? 38 : 25;

  const notesFa: string[] = [
    `BMR شما حدود ${bmr} کیلوکالری و نیاز روزانهٔ تخمینی (TDEE) حدود ${tdee} کیلوکالری است.`,
    `هدف «${INTAKE_GOAL_LABELS_FA[input.goal]}»: ${calorieTarget} کیلوکالری در روز پیشنهاد می‌شود.`,
  ];
  if (bmi < 18.5) notesFa.push('BMI پایین است؛ افزایش وزن تدریجی با غذاهای مغذی توصیه می‌شود.');
  if (bmi >= 30) notesFa.push('BMI در محدودهٔ چاقی است؛ کاهش وزن تدریجی (۰٫۵ کیلو در هفته) ایمن‌تر است.');
  if (diabetic) notesFa.push('با توجه به قند خون/HbA1c بالا، سهم کربوهیدرات ۴۰٪ در نظر گرفته شد و هماهنگی با پزشک/متخصص ضروری است.');
  else if (prediabetic) notesFa.push('قند خون در محدودهٔ پیش‌دیابت است؛ فیبر بیشتر و قندهای سادهٔ کمتر توصیه می‌شود.');
  if (input.goal === 'muscle-gain') notesFa.push('برای عضله‌سازی، پروتئین را در ۳ تا ۵ وعده پخش کنید و تمرین مقاومتی داشته باشید.');

  return {
    bmi,
    bmiCategoryFa: bmiCategoryFa(bmi),
    bmr,
    tdee,
    calorieTarget,
    proteinTarget,
    carbsTarget,
    fatTarget,
    fiberTarget,
    goalType: input.goal,
    notesFa,
  };
}
