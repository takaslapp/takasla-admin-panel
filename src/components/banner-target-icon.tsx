import { Compass, ExternalLink, MessageSquare, Package, PlusCircle, PointerOff, User } from "lucide-react";
import type { BannerTargetType } from "@/lib/banners";

const ICONS: Record<BannerTargetType, React.ComponentType<{ className?: string }>> = {
  explore: Compass,
  profile: User,
  create_listing: PlusCircle,
  messages: MessageSquare,
  listing_detail: Package,
  external_url: ExternalLink,
  none: PointerOff,
};

export function BannerTargetIcon({ type, className }: { type: BannerTargetType; className?: string }) {
  const Icon = ICONS[type] ?? PointerOff;
  return <Icon className={className} />;
}
