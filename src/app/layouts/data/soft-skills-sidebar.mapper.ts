
import { SidebarMenuItem } from '../../core/interface/sidebar-menu.models';

export interface SoftSkillsSidebarRecord {
  vId: number;
  training: string;
  processTraining: number | null;
  moduleId: number | null;
  videoId: string | null;
  vFlag: number | null;
  orderId: number | null;
  parentId: number | null;
  active: number | null;
  navigationPath: string | null;
  children: SoftSkillsSidebarRecord[];
}

const LEARN_HUB_BASE_ROUTE = '/app/learn-hub';
const DASHBOARD_VID = 2;
const ARCHIVES_VID = 3;

function getNavigationRoute(record: SoftSkillsSidebarRecord): string {
  const navigationPath = record.navigationPath?.trim();

  if (navigationPath?.startsWith(`${LEARN_HUB_BASE_ROUTE}/`)) {
    return navigationPath;
  }

  if (record.vId === DASHBOARD_VID) {
    return `${LEARN_HUB_BASE_ROUTE}/dashboard`;
  }

    if (record.vId === ARCHIVES_VID) {
    return `${LEARN_HUB_BASE_ROUTE}/soft-skills/archives`;
  }
  
  return `${LEARN_HUB_BASE_ROUTE}/content/${record.vId}`;
}

function mapMenu(record: SoftSkillsSidebarRecord): SidebarMenuItem {
  const children = (record.children ?? [])
    .filter(child => child.active === 1 && !!child.training?.trim())
    .map(mapMenu);

  const isVideo = record.vFlag === 1;
  const isModule = record.processTraining !== null && record.vFlag === null;
  const isDashboard = record.vId === DASHBOARD_VID;

  return {
    id: `soft-skills-dynamic-${record.vId}`,
    label: record.training.trim(),
    icon: isDashboard ? 'pi pi-chart-bar' : children.length > 0 || isModule ? 'pi pi-folder' : isVideo ? 'pi pi-video' : 'pi pi-file',
    ...(children.length > 0 ? { children } : { route: getNavigationRoute(record) })
  };
}

export function buildSoftSkillsResourceMenu(records: SoftSkillsSidebarRecord[]): SidebarMenuItem[] {
  return records
    .filter(record => record.active === 1 && record.processTraining === null && record.parentId === null && !!record.training?.trim())
    .map(mapMenu);
}
