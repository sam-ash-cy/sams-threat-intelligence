import type { CategoryIcon as CategoryIconName } from "@sti/core";
import {
  BookOpen,
  Brain,
  Bug,
  Building2,
  Cloud,
  Code,
  Cpu,
  Database,
  Eye,
  Factory,
  FileText,
  Flame,
  Folder,
  Globe,
  GraduationCap,
  KeyRound,
  Landmark,
  Link,
  Lock,
  type LucideIcon,
  Mail,
  Network,
  Newspaper,
  Package,
  Radar,
  Scale,
  Search,
  Server,
  Shield,
  Skull,
  Smartphone,
  TriangleAlert,
  Wrench,
  Zap,
} from "lucide-react";

/** Every icon a Category may name (CATEGORY_ICONS in @sti/core), so only these are bundled. */
const ICONS: Record<CategoryIconName, LucideIcon> = {
  "book-open": BookOpen,
  brain: Brain,
  bug: Bug,
  "building-2": Building2,
  cloud: Cloud,
  code: Code,
  cpu: Cpu,
  database: Database,
  eye: Eye,
  factory: Factory,
  "file-text": FileText,
  flame: Flame,
  folder: Folder,
  globe: Globe,
  "graduation-cap": GraduationCap,
  "key-round": KeyRound,
  landmark: Landmark,
  link: Link,
  lock: Lock,
  mail: Mail,
  network: Network,
  newspaper: Newspaper,
  package: Package,
  radar: Radar,
  scale: Scale,
  search: Search,
  server: Server,
  shield: Shield,
  skull: Skull,
  smartphone: Smartphone,
  "triangle-alert": TriangleAlert,
  wrench: Wrench,
  zap: Zap,
};

/** A Category's icon, decorative only; nothing when it has none. */
export function CategoryIcon({
  name,
  size = 18,
}: {
  name: CategoryIconName | null;
  size?: number;
}) {
  if (name === null) return null;
  const Icon = ICONS[name];
  return <Icon size={size} aria-hidden="true" className="shrink-0 text-text-secondary" />;
}
