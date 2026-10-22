import { createUserNotification } from "./user-notifications";
import { sendPushToUser } from "./push";

export async function notifyWelcomeRegistered(userId: number, lang: "ar" | "en") {
  const eventKey = `welcome:reg:${userId}`;
  if (lang === "en") {
    await createUserNotification({
      userId,
      type: "welcome",
      titleAr: "أهلاً بيك في eGold Live!",
      titleEn: "Welcome to eGold Live!",
      bodyAr: "نورت موقعنا! تم إنشاء حسابك بنجاح. نتمنى لك تجربة ممتعة.",
      bodyEn: "Your account has been created successfully. We're glad you're here!",
      url: "/",
      lang,
      eventKey,
    });
    await sendPushToUser(userId, {
      title: "Welcome to eGold Live!",
      body: "Your account has been created successfully. We're glad you're here!",
      url: "/",
      tag: "welcome-reg",
    });
  } else {
    await createUserNotification({
      userId,
      type: "welcome",
      titleAr: "أهلاً بيك في eGold Live!",
      titleEn: "Welcome to eGold Live!",
      bodyAr: "نورت موقعنا! تم إنشاء حسابك بنجاح. نتمنى لك تجربة ممتعة.",
      bodyEn: "Your account has been created successfully. We're glad you're here!",
      url: "/",
      lang,
      eventKey,
    });
    await sendPushToUser(userId, {
      title: "أهلاً بيك في eGold Live!",
      body: "نورت موقعنا! تم إنشاء حسابك بنجاح. نتمنى لك تجربة ممتعة.",
      url: "/",
      tag: "welcome-reg",
    });
  }
}

export async function notifyWelcomeBack(userId: number, lang: "ar" | "en") {
  const k = `welcome:back:${userId}:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`;
  if (lang === "en") {
    await createUserNotification({
      userId,
      type: "welcome_back",
      titleAr: "أهلاً بعودتك!",
      titleEn: "Welcome back!",
      bodyAr: "سعداء بعودتك إلى eGold Live. نتمنى لك يومًا سعيدًا!",
      bodyEn: "It's great to have you back on eGold Live. Have a great day!",
      url: "/",
      lang,
      eventKey: k,
    });
    await sendPushToUser(userId, {
      title: "Welcome back!",
      body: "It's great to have you back on eGold Live. Have a great day!",
      url: "/",
      tag: "welcome-back",
    });
  } else {
    await createUserNotification({
      userId,
      type: "welcome_back",
      titleAr: "أهلاً بعودتك!",
      titleEn: "Welcome back!",
      bodyAr: "سعداء بعودتك إلى eGold Live. نتمنى لك يومًا سعيدًا!",
      bodyEn: "It's great to have you back on eGold Live. Have a great day!",
      url: "/",
      lang,
      eventKey: k,
    });
    await sendPushToUser(userId, {
      title: "أهلاً بعودتك!",
      body: "سعداء بعودتك إلى eGold Live. نتمنى لك يومًا سعيدًا!",
      url: "/",
      tag: "welcome-back",
    });
  }
}
