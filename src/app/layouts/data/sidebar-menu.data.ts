import { UserRole } from '../../core/enums/user-role.enum';
import { SidebarMenuItem, SidebarProject } from '../../core/interface/sidebar-menu.models';

interface MenuDefinition {
  label: string;
  icon?: string;
  route?: string;
  children?: MenuDefinition[];
  allowedRoles?: readonly UserRole[];
}

interface ProjectDefinition {
  id: string;
  label: string;
  icon: string;
  items: MenuDefinition[];
}

const SUPER_ADMIN_ONLY: readonly UserRole[] = [UserRole.SuperAdmin];
const LMS_ADMIN_ROLES: readonly UserRole[] = [UserRole.SuperAdmin, UserRole.LMSAdmin];
const LEARN_HUB_ROLES: readonly UserRole[] = [
  UserRole.SuperAdmin, UserRole.Auditor, UserRole.User, UserRole.Client,
  UserRole.TeamLead, UserRole.Manager, UserRole.LMSAdmin, UserRole.Bot, UserRole.PracticeLead
];

function page(label: string, icon = 'pi pi-circle', allowedRoles?: readonly UserRole[], route?: string): MenuDefinition {
  return { label, icon, allowedRoles, route };
}

function group(label: string, children: MenuDefinition[], icon = 'pi pi-folder', allowedRoles?: readonly UserRole[]): MenuDefinition {
  return { label, icon, children, allowedRoles };
}

function trainingSettingPage(label: string, action: string): MenuDefinition {
  return page(label, 'pi pi-circle', LMS_ADMIN_ROLES, `/app/learn-hub/soft-skills-training-setting/${action}`);
}

function slug(value: string): string {
  return value.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function filterMenusByRole(items: MenuDefinition[], role: UserRole): MenuDefinition[] {
  return items.flatMap(item => {
    if (item.allowedRoles?.length && !item.allowedRoles.includes(role)) return [];
    if (!item.children) return [item];

    const children = filterMenusByRole(item.children, role);
    if (!children.length && item.label !== 'Soft Skills') return [];
    return [{ ...item, children }];
  });
}

function buildItems(items: MenuDefinition[], path: string[]): SidebarMenuItem[] {
  return items.map(item => {
    const currentPath = [...path, slug(item.label)];
    return {
      id: currentPath.join('-'),
      label: item.label,
      icon: item.icon,
      ...(item.children !== undefined
        ? { children: buildItems(item.children, currentPath) }
        : { route: item.route ?? `/app/${currentPath.join('/')}` })
    };
  });
}

function project(definition: ProjectDefinition, items: MenuDefinition[]): SidebarProject {
  return {
    id: definition.id,
    label: definition.label,
    icon: definition.icon,
    items: buildItems(items, [definition.id])
  };
}

const PROJECT_DEFINITIONS: ProjectDefinition[] = [
  {
    id: 'connect',
    label: 'Connect',
    icon: 'pi pi-desktop',
    items: [
      page('Dashboard', 'pi pi-home'),
      page('Productionsss', 'pi pi-chart-bar'),
      page('View SOP', 'pi pi-book'),
      page('CAPA Tracker', 'pi pi-check-square'),
      group('Analytics', [
        page('By Client'),
        page('By Processor'),
        page('Employee Monitor')
      ], 'pi pi-chart-bar'),
      page('Reports', 'pi pi-file'),
      group('Setting', [
        page('User Management'),
        page('Client Management'),
        group('Masters', [page('Role Types')], 'pi pi-sitemap'),
        // group('SPLI', [page('BDM'), page('Agency')], 'pi pi-sitemap')
      ], 'pi pi-cog', SUPER_ADMIN_ONLY),
      group('User profile', [
        page('My profile'),
        page('change password'),
        page('login history')
      ], 'pi pi-user')
    ]
  },
  {
    id: 'connect-portal',
    label: 'Connect Portal',
    icon: 'pi pi-sitemap',
    items: [
      page('Dashboard', 'pi pi-home'),
      page('Home', 'pi pi-home'),
      group('Analytics', [
        page('By Client'),
        page('By Processor'),
        page('Employee Monitor')
      ], 'pi pi-chart-bar'),
      page('Processes', 'pi pi-sitemap'),
      page('Transitions', 'pi pi-arrow-right-arrow-left'),
      page('Tickets', 'pi pi-ticket'),
      page('File Manager', 'pi pi-folder'),
      page('Billing', 'pi pi-wallet'),
      page('Teams', 'pi pi-users'),
      page('Performer Score By Practice', 'pi pi-chart-line')
    ]
  },
  {
    id: 'learn-hub',
    label: 'Learn Hub',
    icon: 'pi pi-book',
    items: [
      group('Soft Skills', [
        group('Settings', [
          trainingSettingPage('Add and Update Process', 'add-and-update-process'),
          trainingSettingPage('Add and Update Module', 'add-and-update-module'),
          trainingSettingPage('Add and Update SubProcess', 'add-and-update-subprocess')
        ], 'pi pi-cog', LMS_ADMIN_ROLES)
      ], 'pi pi-users'),
      group('Technical Skills', [
        group('Home', [page('Dashboard'), page('Pre-Domain')], 'pi pi-home'),
        group('Resource Center (Main Menu)', [
          group('Tax administration (Sub Menu)', [
            group('Basics (Modules)', [page('Tax Pre Domain (Course)')])
          ])
        ], 'pi pi-book'),
        group('Menu Setting', [
          page('Add and Update Main Menu'),
          page('Add and Update Sub Menu'),
          page('Add and Update Modules'),
          page('Add and Update Course Menu')
        ], 'pi pi-cog', LMS_ADMIN_ROLES),
        group('Add & View QA', [page('Add Question and Answer'), page('View & Update QA')]),
        group('Assign Module / Course', [
          page('Module Allocation'), page('Re-assign Course'), page('Assign Next Module')
        ]),
        group('Report', [
          page('User Performance Scorecard'), page('Time Monitor'),
          page('PreDomain Scorecard'), page('Users Reports')
        ], 'pi pi-chart-bar'),
        group('Notification', [page('Update Notification')], 'pi pi-bell'),
        group('Add Updates', [page('Process Updates')])
      ], 'pi pi-desktop'),
      group('Security Protocols', [
        group('Home', [page('Dashboard'), page('Archives')], 'pi pi-home'),
        group('Resource Center (Main Menu)', [
          group('Information Technology (Departments)', [page('Cybersecurity (Courses)')])
        ], 'pi pi-book'),
        group('Menu Setting', [
          page('Add and Update Main Menu'),
          page('Add and Update Departments'),
          page('Add and Update Courses')
        ], 'pi pi-cog', LMS_ADMIN_ROLES),
        group('Add & View QA', [page('Add Question and Answer')]),
        group('Report', [page('Phishing Awareness Results'), page('POSH Awareness Results')], 'pi pi-chart-bar'),
        group('Unlock', [page('Unlock Access')], 'pi pi-lock-open'),
        group('Notification', [page('Update Notification')], 'pi pi-bell')
      ], 'pi pi-shield'),
      group('Skill Check', [
        group('Home', [page('Dashboard')], 'pi pi-home'),
        group('Resource Center (Main Menu)', [page('Skill Check Assessment (Sub Menu)')], 'pi pi-book'),
        page('QA Upload', 'pi pi-circle', LMS_ADMIN_ROLES),
        page('Reports'),
        page('Approve 3rd Attempt')
      ], 'pi pi-check-circle')
    ]
  }
];

function getAllowedProjectIds(role: UserRole): readonly string[] {
  if (role === UserRole.SuperAdmin) return ['connect', 'connect-portal', 'learn-hub'];
  if (role === UserRole.Client) return ['connect-portal', 'learn-hub'];
  if (role === UserRole.User || role === UserRole.Manager) return ['connect', 'learn-hub'];
  if (LEARN_HUB_ROLES.includes(role)) return ['learn-hub'];
  return [];
}

export function getSidebarProjectsByRole(role: UserRole | null): SidebarProject[] {
  if (role === null) return [];

  const allowedProjectIds = getAllowedProjectIds(role);
  return PROJECT_DEFINITIONS
    .filter(definition => allowedProjectIds.includes(definition.id))
    .map(definition => {
      let items = filterMenusByRole(definition.items, role);
      if (role === UserRole.User && definition.id === 'connect') {
        items = items.filter(item => item.label !== 'Analytics');
      }
      return project(definition, items);
    })
    .filter(item => item.items.length > 0);
}

export const SIDEBAR_PROJECTS: SidebarProject[] = getSidebarProjectsByRole(UserRole.SuperAdmin);
