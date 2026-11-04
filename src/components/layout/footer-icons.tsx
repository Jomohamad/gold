import {
  AtSign,
  Building2,
  Camera,
  Contact,
  ExternalLink,
  Globe,
  Link2,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Music2,
  Phone,
  Play,
  Rss,
  Send,
  Share2,
  ShoppingBag,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import type { FooterIconKey } from "@/lib/footer";

/**
 * Maps the stable icon keys stored in the database to the icon library the
 * dashboard already uses. Brand icons are not bundled by this lucide version, so
 * platforms map to a close generic glyph (e.g. Instagram -> camera).
 */
const FOOTER_ICON_COMPONENTS: Record<FooterIconKey, LucideIcon> = {
  globe: Globe,
  x: X,
  "at-sign": AtSign,
  mail: Mail,
  phone: Phone,
  send: Send,
  "message-circle": MessageCircle,
  "message-square": MessageSquare,
  camera: Camera,
  play: Play,
  music: Music2,
  "map-pin": MapPin,
  link: Link2,
  rss: Rss,
  share: Share2,
  "external-link": ExternalLink,
  users: Users,
  contact: Contact,
  building: Building2,
  "shopping-bag": ShoppingBag,
};

export function FooterIcon({ name, className }: { name: string; className?: string }) {
  const Icon = FOOTER_ICON_COMPONENTS[name as FooterIconKey] ?? Link2;
  return <Icon className={className} aria-hidden="true" />;
}
