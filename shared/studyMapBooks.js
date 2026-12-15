// Ministry Grade 12 book listings, edition 2025. This is not a graduation requirement list.
// https://www.moe.edu.ps/class12/books
export const officialByStream = {
  scientific: ["arabic","islamic","english","math","physics","chemistry","scienceTech","biology"],
  literary: ["arabic","literature","geography","history","technology","islamic","artsMath","english","readingPlus","scienceCulture"],
  commercial: ["arabic","islamic","technology"],
  industrial: ["islamic"],
  sharia: ["arabic","literature","technology","history"]
};
// 2025 PDF contents on page 5. Labels are abbreviated for the planner.
export const termForUnit = (id, unitIndex) =>
  id === "literature" ? (unitIndex < 5 ? "الفصل الأول" : "الفصل الثاني") : null;
export const additionalBooks = {
  literature: ["الأدب والبلاغة", [
    ["المدارس الشعرية الحديثة", "نشأة المدارس الحديثة|الإحياء|المهجر|التفعيلة"],
    ["اتجاهات الشعر المعاصر", "الاتجاه الوطني|الاتجاه القومي|ما لم تقله زرقاء اليمامة"],
    ["ظواهر الشعر العربي المعاصر", "الاغتراب|غريب على الخليج"],
    ["الشعر الفلسطيني الحديث", "مدخل إلى الشعر الفلسطيني|التشرّد وأبد الصبّار|الأرض والثورة وجفرا"],
    ["البلاغة العربية · التشبيه", "التشبيه المفرد|التشبيه التمثيلي|التشبيه الضمني"],
    ["النثر الأدبي الحديث", "القصة القصيرة|نافخ الدواليب|الرواية|الطنطورية|المسرحية|مغامرة رأس المملوك جابر"],
    ["البلاغة العربية · الاستعارة", "الحقيقة والمجاز|الاستعارة المكنية|الاستعارة التصريحية"]
  ]],
  history: ["الدراسات التاريخية", [
    ["فتوحات وحروب عابرة للقارات", "أنواع الحروب ودوافعها|الفتوحات الإسلامية|الحروب الفرنجية|الحرب العالمية الأولى|الحرب العالمية الثانية"],
    ["ثورات شعبية", "مفهوم الثورة|ثورة الجزائر|الانتفاضة الفلسطينية الأولى|الحراك العربي عام ٢٠١٠"],
    ["إمبراطوريات عابرة للقوميات", "النظام الإمبراطوري|بيزنطة|الدولة العثمانية|الإمبراطورية البريطانية|الهيمنة العالمية والولايات المتحدة"]
  ]],
  technology: ["التكنولوجيا", [
    ["معالجة البيانات", "الجداول الإلكترونية|حفظ البيانات وعرضها"],
    ["شبكات الاتصال", "طبقة ربط البيانات|طبقة الشبكة"],
    ["الحياة في العالم الافتراضي", "المواقع الإلكترونية|التواصل الاجتماعي|المهن المستقبلية في العالم الافتراضي"]
  ]]
};
export const ministryBooks = {
  arabic: "ArabicMotalaa12%202025%20Tawjihi.pdf",
  islamic: "Islamic12%202025%20Tawjihi.pdf",
  chemistry: "Chemistry12%202025%20Tawjihi%20Elmi.pdf",
  physics: "Physics12%202025%20Tawjihi.pdf",
  math: "MathElmi12%202025%20Tawjihi.pdf",
  artsMath: "Math12Adabi%202025%20Tawjihi.pdf",
  history: "History12%202025%20Tawjihi.pdf",
  technology: "IT%20Adabi12Book%202025%20Tawjihi.pdf",
  literature: "ARABICadab12%202025%20Tawjihi.pdf",
};
