export interface RoleTypeResponseDto {
  roleId: number;
  roleName: string;
  active: boolean;
}

export interface RoleTypeGridRequest {
  page: number;
  pageSize: number;
  search: string | null;
  sortBy: string;
  sortDirection: 'asc' | 'desc';
  active: boolean | null;
}

export interface GridColumn {
  field: string;
  header: string;
  type: string;
  sortable: boolean;
  sortKey: string;
  width?: string | null;
  dateFormat?: string | null;
  badgeMap?: Record<string, string> | null;
}

export interface GridActionHideWhen {
  field: string;
  equals: boolean | number | string | null;
}

export interface GridAction {
  label: string;
  type: string;
  method: string;
  variant: string;
  icon: string;
  hideWhen: GridActionHideWhen | null;
}

export interface GridFilter {
  field: string;
  label: string;
  inputType: string;
  format: string | null;
  dropdownFunction: string | null;
  isRequired: boolean;
  defaultValue: string | null;
}

export interface RoleTypeGridResponse {
  items: RoleTypeResponseDto[];
  totalCount: number;
  totalPages: number;
  page: number;
  pageSize: number;
  columns: GridColumn[];
  actions: GridAction[];
  filters: GridFilter[];
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export interface RoleTypeActionEvent {
  method: string;
  row: RoleTypeResponseDto;
}

export interface RoleTypeRequestDto {
  roleId: number;
  roleName: string;
  active: boolean;
}

export interface RoleTypeResponseDto {
  roleId: number;
  roleName: string;
  active: boolean;
}

export interface RoleTypeApiResponse<T> {
  success?: boolean;
  message?: string;
  data?: T;
  errors?: string[];
}