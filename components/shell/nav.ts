import { Activity, BarChart3, Bell, CalendarClock, ClipboardList, FileText, FlaskConical, Gauge, History, LayoutDashboard, LineChart, MonitorDot, Package, Settings, ShieldAlert, SlidersHorizontal, Users, Wrench, type LucideIcon } from 'lucide-react';

export interface NavItem { href: string; label: string; short?: string; icon: LucideIcon; perm?: string; group: string }
export const NAV: NavItem[] = [
  { href: '/', label: 'Tableau de bord', short: 'Accueil', icon: LayoutDashboard, group: 'Pilotage' },
  { href: '/saisie', label: 'Saisie des contrôles', short: 'Saisie', icon: FlaskConical, perm: 'results.enter', group: 'Contrôles' },
  { href: '/cartes', label: 'Cartes de Levey-Jennings', short: 'Cartes', icon: LineChart, group: 'Contrôles' },
  { href: '/supervision', label: 'QC Monitoring Center', short: 'Supervision', icon: MonitorDot, group: 'Contrôles' },
  { href: '/alertes', label: 'Alertes', icon: Bell, group: 'Qualité' },
  { href: '/non-conformites', label: 'Non-conformités', short: 'NC', icon: ShieldAlert, group: 'Qualité' },
  { href: '/actions-correctives', label: 'Actions correctives', short: 'Actions', icon: ClipboardList, group: 'Qualité' },
  { href: '/statistiques', label: 'Statistiques', icon: BarChart3, group: 'Analyse' },
  { href: '/performances', label: 'Performances analytiques', short: 'Sigma', icon: Gauge, group: 'Analyse' },
  { href: '/rapports', label: 'Rapports', icon: FileText, perm: 'reports.export', group: 'Analyse' },
  { href: '/historique', label: 'Historique et audit', short: 'Historique', icon: History, group: 'Analyse' },
  { href: '/lots', label: 'Gestion des lots', short: 'Lots', icon: Package, group: 'Ressources' },
  { href: '/evenements', label: 'Événements techniques', short: 'Événements', icon: Wrench, group: 'Ressources' },
  { href: '/administration', label: 'Administration', icon: SlidersHorizontal, perm: 'config.manage', group: 'Administration' },
  { href: '/utilisateurs', label: 'Gestion des utilisateurs', short: 'Utilisateurs', icon: Users, perm: 'users.manage', group: 'Administration' },
  { href: '/parametres', label: 'Paramètres généraux', short: 'Paramètres', icon: Settings, group: 'Administration' },
];
export const MOBILE_NAV = ['/', '/saisie', '/supervision', '/alertes'];
export { Activity, CalendarClock };
