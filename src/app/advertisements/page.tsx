import type { Metadata } from "next";
import AdvertisementsContent from "./advertisements-content";

export const metadata: Metadata = {
  title: "الإعلانات",
  description: "جميع الإعلانات والعروض المتاحة حالياً على موقع ذهب لأسعار الذهب في مصر.",
};

export default function AdvertisementsPage() {
  return <AdvertisementsContent />;
}