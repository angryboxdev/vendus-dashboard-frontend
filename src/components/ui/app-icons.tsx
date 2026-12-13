import type { LucideIcon, LucideProps } from "lucide-react";
import {
  Images,
  Flag,
  List,
  ZoomIn,
  ZoomOut,
  Maximize2,
  MoveHorizontal,
  RotateCw,
  ExternalLink,
  Printer,
  PanelLeft,
  Camera,
  RefreshCw,
  ScanLine,
  Lock,
  Settings,
  Archive,
  ChefHat,
  Briefcase,
  CreditCard,
  Folder,
  IdCard,
  MapPin,
  Phone,
  ArrowLeftRight,
  Building2,
  CalendarDays,
  CalendarOff,
  ChartColumn,
  ChartPie,
  CircleAlert,
  Clock,
  Columns3,
  Download,
  FileText,
  HeartHandshake,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  Mail,
  MapPinOff,
  LogOut,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
  Receipt,
  Store,
  Upload,
  UserCog,
  UserPlus,
  Users,
  Wallet,
  House,
  ClipboardList,
  Megaphone,
  ListChecks,
  MessageSquareText,
  UserRound,
  ChevronRight,
  Pencil,
  EllipsisVertical,
  Truck,
} from "lucide-react";

/**
 * Ícones Lucide (ISC; ver THIRD_PARTY_NOTICES.md) — único ponto de entrada da
 * aplicação: nunca importar de `lucide-react` diretamente. Mesmo estilo do kit
 * (`icons.tsx`): traço 1.75, `currentColor`, 20 px por omissão (18–22),
 * decorativos (`aria-hidden`) — o texto ao lado ou o `aria-label` do botão diz
 * o que fazem. Só os ícones em uso entram no bundle.
 */
export type AppIconProps = Omit<LucideProps, "ref"> & { size?: number };

function wrap(Icon: LucideIcon) {
  const C = ({ size = 20, strokeWidth = 1.75, ...rest }: AppIconProps) => <Icon size={size} strokeWidth={strokeWidth} aria-hidden="true" focusable="false" {...rest} />;
  return C;
}

/** Catálogo por chave (a sidebar guarda só a chave no domínio, sem React). */
export const APP_ICONS = {
  profitability: wrap(ChartPie),
  stock: wrap(Package),
  people: wrap(Users),
  crm: wrap(HeartHandshake),
  financial: wrap(Wallet),
  cashClosings: wrap(Receipt),
  airMenu: wrap(QrCode),
  vendus: wrap(Store),
  company: wrap(Building2),
  users: wrap(UserCog),
  deviceTokens: wrap(KeyRound),
  settings: wrap(Settings),
  lock: wrap(Lock),
  overview: wrap(LayoutDashboard),
  rosters: wrap(CalendarDays),
  attendance: wrap(Clock),
  absences: wrap(CalendarOff),
  documents: wrap(FileText),
  legacy: wrap(Archive),
  recipes: wrap(ChefHat),
  transfers: wrap(ArrowLeftRight),
  reports: wrap(ChartColumn),
  personAdd: wrap(UserPlus),
  invite: wrap(Mail),
  /** Origem «recebida por email» (finance-v2). */
  mail: wrap(Mail),
  list: wrap(List),
  /** Feriado (calendário de pagamentos). */
  holiday: wrap(Flag),
  download: wrap(Download),
  upload: wrap(Upload),
  columns: wrap(Columns3),
  incomplete: wrap(CircleAlert),
  noLocation: wrap(MapPinOff),
  collapse: wrap(PanelLeftClose),
  expand: wrap(PanelLeftOpen),
  logout: wrap(LogOut),
  more: wrap(LayoutGrid),
  folder: wrap(Folder),
  identity: wrap(IdCard),
  contact: wrap(Phone),
  address: wrap(MapPin),
  work: wrap(Briefcase),
  pay: wrap(CreditCard),
  // Portal do Colaborador (barra de baixo e «Mais»).
  home: wrap(House),
  requests: wrap(ClipboardList),
  news: wrap(Megaphone),
  tasks: wrap(ListChecks),
  customRequests: wrap(MessageSquareText),
  profile: wrap(UserRound),
  chevronRight: wrap(ChevronRight),
  // Fichas (ex.: fornecedor): editar um bloco e menu de mais ações.
  edit: wrap(Pencil),
  moreVertical: wrap(EllipsisVertical),
  delivery: wrap(Truck),
  /** Fornecedores (entrada própria no menu, 2026-12-06). */
  suppliers: wrap(Truck),
  /** Financeiro V2 (protótipo): fotografar fatura, tentar de novo a leitura, leitura de documentos. */
  camera: wrap(Camera),
  gallery: wrap(Images),
  retry: wrap(RefreshCw),
  scan: wrap(ScanLine),
  /** Visualizador de documentos (Financeiro V2). */
  zoomIn: wrap(ZoomIn),
  zoomOut: wrap(ZoomOut),
  fitPage: wrap(Maximize2),
  fitWidth: wrap(MoveHorizontal),
  rotate: wrap(RotateCw),
  external: wrap(ExternalLink),
  print: wrap(Printer),
  thumbnails: wrap(PanelLeft),
} as const;

export type AppIconKey = keyof typeof APP_ICONS;

export function AppIcon({ name, ...props }: AppIconProps & { name: AppIconKey }) {
  const C = APP_ICONS[name];
  return <C {...props} />;
}
