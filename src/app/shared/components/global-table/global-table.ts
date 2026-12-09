
import {
  Component, DestroyRef, Input, OnChanges, OnInit,
  Output, EventEmitter, SimpleChanges, inject, signal, computed
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subject, catchError, debounceTime, distinctUntilChanged, finalize, of, startWith, switchMap, from as rxFrom } from 'rxjs';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { SelectModule } from 'primeng/select';
import ExcelJS from 'exceljs';
import { DatePickerModule } from 'primeng/datepicker';
export type SortDirection = 'asc' | 'desc';

export interface GridColumn {
  field: string;
  header: string;
  type?: 'text' | 'number' | 'date' | 'boolean' | 'badge' | string;
  sortable?: boolean;
  sortKey?: string | null;
  width?: string | null;
  dateFormat?: string | null;
  badgeMap?: Record<string, string> | null;
}

export interface GridAction {
  label: string;
  type?: 'button' | 'link' | string;
  method: string;
  variant?: string | null;
  icon?: string | null;
  hideWhen?: {
    field: string;
    equals: unknown;
  } | null;
}

export interface GridActionEvent<T> {
  method: string;
  row: T;
}

export interface GridPagedResult<T> {
  columns: GridColumn[];
  actions: GridAction[];
  filters: GridFilter[];
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export interface GridApiResponse<T> {
  data: GridPagedResult<T> | null;
  success: boolean;
  message: string;
  statusCode: number;
  errors: string[];
}

export interface GridFilter {
  field: string;
  label: string;
  inputType: 'text' | 'number' | 'date' | 'dropdown' | 'checkbox' | 'hidden' | string;
  format?: string | null;            // 'MM' | 'YYYY'
  dropdownFunction?: string | null;  // key into dropdownResolvers
  isRequired: boolean;
  defaultValue?: string | null;
}

export interface DropdownOption {
  label: string;
  value: string | number | boolean | null;
}

export type DropdownResolver =
  () => Observable<DropdownOption[]> | Promise<DropdownOption[]> | DropdownOption[];

@Component({
  selector: 'app-global-table',
  standalone: true,
  imports: [CommonModule, FormsModule, TableModule, TagModule, SelectModule, DatePickerModule],
  templateUrl: './global-table.html',
  styleUrl: './global-table.scss'
})

export class GlobalTable<T extends Record<string, any> = Record<string, any>>
  implements OnInit, OnChanges {

  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  @Input() endpoint = '';
  @Input() pageSize = 10;
  @Input() pageSizeOptions: number[] = [10, 25, 50, 100];
  @Input() defaultSortBy = '';
  @Input() defaultSortDirection: SortDirection = 'asc';
  @Input() searchPlaceholder = 'Search...';
  @Input() exportFileName = 'Export.xlsx';
  @Input() extraParams: Record<string, string | number | boolean | null | undefined> = {};
  // Parent supplies functions keyed by the SP's DropdownFunction name
  @Input() dropdownResolvers: Record<string, DropdownResolver> = {};
  readonly filters = signal<GridFilter[]>([]);
  readonly filterValues = signal<Record<string, unknown>>({});
  readonly dropdownOptions = signal<Record<string, DropdownOption[]>>({});

  readonly visibleFilters = computed(() =>
    this.filters().filter(f => f.inputType?.toLowerCase() !== 'hidden')
  );

  private readonly filterChange$ = new Subject<void>();
  private readonly filterDefaults: Record<string, unknown> = {};
  private readonly loadedDropdowns = new Set<string>();
  //END

  @Output() actionClick = new EventEmitter<GridActionEvent<T>>();
  @Output() rowClick = new EventEmitter<T>();

  readonly columns = signal<GridColumn[]>([]);
  readonly actions = signal<GridAction[]>([]);
  readonly rows = signal<T[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly page = signal(1);
  readonly totalCount = signal(0);
  readonly totalPages = signal(0);
  readonly search = signal('');
  readonly sortBy = signal('');
  readonly sortDirection = signal<SortDirection>('asc');

  readonly from = computed(() =>
    this.totalCount() === 0 ? 0 : (this.page() - 1) * this.pageSize + 1
  );

  readonly to = computed(() =>
    Math.min(this.page() * this.pageSize, this.totalCount())
  );

  readonly pages = computed(() => {
    const total = this.totalPages();
    const current = this.page();
    const start = Math.max(1, Math.min(current - 2, total - 4));
    const end = Math.min(total, start + 4);

    return Array.from(
      { length: Math.max(0, end - start + 1) },
      (_, i) => start + i
    );
  });

  private readonly reload$ = new Subject<void>();
  private readonly search$ = new Subject<string>();
  private initialized = false;

  ngOnInit(): void {
    this.sortBy.set(this.defaultSortBy);
    this.sortDirection.set(this.defaultSortDirection);
    //karthi
    this.filterChange$
      .pipe(debounceTime(400), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.page.set(1);
        this.reload();
      });
    //End

    this.search$
      .pipe(
        debounceTime(400),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        this.page.set(1);
        this.reload();
      });

    this.reload$
      .pipe(
        startWith(undefined),
        switchMap(() => {
          if (!this.endpoint.trim()) {
            this.error.set('API endpoint is not configured.');
            this.loading.set(false);
            return of(null);
          }

          this.loading.set(true);
          this.error.set(null);

          return this.http.get<GridApiResponse<T>>(
            this.endpoint,
            { params: this.buildParams() }
          ).pipe(
            catchError((error: HttpErrorResponse) => {
              this.error.set(
                error.error?.message || 'Unable to load records. Please try again.'
              );
              return of(null);
            }),
            finalize(() => this.loading.set(false))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(response => {
        if (!response) {
          this.rows.set([]);
          this.totalCount.set(0);
          this.totalPages.set(0);
          return;
        }

        if (!response.success || !response.data) {
          this.error.set(response.message || 'Unable to retrieve records.');
          this.rows.set([]);
          this.totalCount.set(0);
          this.totalPages.set(0);
          return;
        }

        const data = response.data;

        this.columns.set(data.columns ?? []);
        this.actions.set(data.actions ?? []);
        //karthi
        this.filters.set(data.filters ?? []);
        this.initFilters(data.filters ?? []);
        //End
        this.rows.set(data.items ?? []);
        this.page.set(data.page);
        this.pageSize = data.pageSize;
        this.totalCount.set(data.totalCount);
        this.totalPages.set(data.totalPages);
      });

    this.initialized = true;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.initialized) return;

    if (changes['endpoint']) {
      this.resetFilterState();
    }
    if (changes['endpoint'] || changes['extraParams']) {
      this.page.set(1);
      this.reload();
    }
  }

  reload(): void {
    this.reload$.next();
  }

  onSearchChange(value: string): void {
    this.search.set(value);
    this.search$.next(value.trim());
  }

  onSort(column: GridColumn): void {
    if (!column.sortable) return;

    const key = column.sortKey || column.field;

    if (this.sortBy() !== key) {
      this.sortBy.set(key);
      this.sortDirection.set('asc');
    } else if (this.sortDirection() === 'asc') {
      this.sortDirection.set('desc');
    } else {
      // Third click: remove sorting
      this.sortBy.set('');
      this.sortDirection.set('asc');
    }

    this.page.set(1);
    this.reload();
  }

  isSorted(column: GridColumn): boolean {
    return this.sortBy() === (column.sortKey || column.field);
  }

  goTo(page: number): void {
    if (page < 1 || page > this.totalPages() || page === this.page()) return;

    this.page.set(page);
    this.reload();
  }

  onPageSizeChange(size: number | string): void {
    this.pageSize = Number(size);
    this.page.set(1);
    this.reload();
  }

  onAction(action: GridAction, row: T, event: Event): void {
    event.preventDefault();
    event.stopPropagation();

    this.actionClick.emit({
      method: action.method,
      row
    });
  }

  visibleActions(row: T): GridAction[] {
    return this.actions().filter(action =>
      !action.hideWhen ||
      this.getValue(row, action.hideWhen.field) !== action.hideWhen.equals
    );
  }

  // Resolve API metadata fields against actual JSON item properties.
  // Example: userId -> user_ID and firstName -> first_Name
  getValue(row: T, field: string): any {
    return field.split('.').reduce((value: any, segment) => {
      if (value == null || typeof value !== 'object') return undefined;

      if (Object.prototype.hasOwnProperty.call(value, segment)) {
        return value[segment];
      }

      const normalize = (text: string) =>
        text.replace(/_/g, '').toLowerCase();

      const matchedKey = Object.keys(value).find(
        key => normalize(key) === normalize(segment)
      );

      return matchedKey ? value[matchedKey] : undefined;
    }, row);
  }

  isEmpty(value: unknown): boolean {
    return value === null || value === undefined || value === '';
  }

  displayValue(row: T, column: GridColumn): string {
    const value = this.getValue(row, column.field);

    if (this.isEmpty(value)) return '-';

    switch (column.type) {
      case 'date': {
        const date = new Date(value);

        return Number.isNaN(date.getTime())
          ? String(value)
          : date.toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
          });
      }

      case 'boolean':
        return value === true ? 'Yes' : value === false ? 'No' : String(value);

      case 'number':
        if (column.field.replace(/_/g, '').toLowerCase() === 'userid') {
          return String(value);
        }

        return typeof value === 'number'
          ? value.toLocaleString('en-IN')
          : String(value);

      default:
        return String(value);
    }
  }

  getBadgeSeverity(row: T, column: GridColumn): 'success' | 'danger' | 'info' | 'warn' | 'secondary' {
    const value = this.getValue(row, column.field);

    if (typeof value === 'boolean') {
      return value ? 'success' : 'secondary';
    }

    const mapped = column.badgeMap?.[String(value)]?.toLowerCase();

    if (mapped?.includes('success') || mapped?.includes('green')) return 'success';
    if (mapped?.includes('danger') || mapped?.includes('red')) return 'danger';
    if (mapped?.includes('warn') || mapped?.includes('yellow')) return 'warn';
    if (mapped?.includes('info') || mapped?.includes('blue')) return 'info';

    return 'secondary';
  }

  trackRow(row: T, index: number): string | number {
    return row['user_ID'] ?? row['id'] ?? index;
  }

  private buildParams(): HttpParams {
    let params = new HttpParams()
      .set('page', String(this.page()))
      .set('pageSize', String(this.pageSize));

    if (this.search().trim()) {
      params = params.set('search', this.search().trim());
    }

    if (this.sortBy()) {
      params = params
        .set('sortBy', this.sortBy())
        .set('sortDirection', this.sortDirection());
    }

    for (const [key, value] of Object.entries(this.extraParams)) {
      if (value !== null && value !== undefined && value !== '') {
        params = params.set(key, String(value));
      }
    }

    //filter
    const values = this.filterValues();
    for (const f of this.filters()) {
      if (f.inputType?.toLowerCase() === 'hidden') continue;   // e.g. loggedInUserId comes from the token

      const serialized = this.serializeFilter(f, values[f.field]);
      if (serialized !== null) {
        params = params.set(f.field, serialized);
      } else {
        params = params.delete(f.field);
      }
    }

    //end
    return params;
  }

  // Export only the current page returned by the API
  async exportExcel(): Promise<void> {
    if (!this.rows().length || !this.columns().length) return;

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Data');
    const columns = this.columns();

    // Excel columns
    worksheet.columns = columns.map(column => ({
      header: column.header,
      key: column.field,
      width: 22
    }));

    // CONNECT dark purple header
    const headerRow = worksheet.getRow(1);
    headerRow.height = 20;

    headerRow.eachCell(cell => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF54258B' }
      };

      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: true,
        color: { argb: 'FFFFFFFF' }
      };

      cell.alignment = {
        vertical: 'middle',
        horizontal: 'center'
      };
    });

    // Export rows with correct Excel data types
    for (const row of this.rows()) {
      const excelRow = worksheet.addRow([]);

      columns.forEach((column, index) => {
        const cell = excelRow.getCell(index + 1);
        const value = this.getValue(row, column.field);
        const fieldName = column.field.toLowerCase();

        // Phone - remove formatting and preserve leading zeros
        if (fieldName === 'phone' || fieldName === 'phonenumber') {
          cell.value = value == null || value === ''
            ? null
            : String(value).replace(/\D/g, '');

          cell.numFmt = '@';
        }

        // Empty values
        else if (value === null || value === undefined || value === '') {
          cell.value = null;
        }

        // Number columns
        else if (column.type === 'number') {
          const numberValue = typeof value === 'number'
            ? value
            : Number(String(value).replace(/,/g, '').trim());

          if (Number.isFinite(numberValue)) {
            cell.value = numberValue;

            // Integer: 201, Decimal: 1250.50
            cell.numFmt = Number.isInteger(numberValue)
              ? '0'
              : '#,##0.00';
          } else {
            cell.value = String(value);
          }
        }

        // Date columns
        else if (column.type === 'date') {
          const dateValue = this.toExcelDate(value);

          if (dateValue) {
            cell.value = dateValue;
            cell.numFmt = 'dd/mm/yyyy';
          } else {
            cell.value = String(value);
          }
        }

        // Other columns
        else {
          cell.value = value instanceof Date
            ? value.toISOString()
            : typeof value === 'object'
              ? JSON.stringify(value)
              : value as string | number | boolean;
        }

        cell.alignment = {
          vertical: 'middle',
          horizontal: column.type === 'number' ? 'right' : 'left'
        };
      });
    }

    // Freeze the header row (no filters)
    worksheet.views = [
      { state: 'frozen', ySplit: 1 }
    ];

    // Generate Excel file
    const buffer = await workbook.xlsx.writeBuffer();

    const blob = new Blob(
      [new Uint8Array(buffer)],
      {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      }
    );

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');

    anchor.href = url;
    anchor.download = this.exportFileName;
    anchor.click();

    URL.revokeObjectURL(url);
  }

  // Convert API dates into Excel date values
  private toExcelDate(value: unknown): Date | null {
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? null : value;
    }

    if (typeof value !== 'string') return null;

    const text = value.trim();

    // ISO date: yyyy-MM-dd or yyyy-MM-ddTHH:mm:ss
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/.exec(text);

    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);

      const date = new Date(year, month - 1, day);

      if (
        date.getFullYear() === year &&
        date.getMonth() === month - 1 &&
        date.getDate() === day
      ) {
        return date;
      }

      return null;
    }

    const timestamp = Date.parse(text);

    return Number.isNaN(timestamp)
      ? null
      : new Date(timestamp);
  }


  // ---------- Filters ----------

  private resetFilterState(): void {
    this.filters.set([]);
    this.filterValues.set({});
    this.dropdownOptions.set({});
    this.loadedDropdowns.clear();
    Object.keys(this.filterDefaults).forEach(k => delete this.filterDefaults[k]);
  }

  // Runs on every response, but only seeds values the first time a field is seen.
  // Later responses echo the applied values, so they must not overwrite user input.
  // Seeds each filter once from DefaultValue. If a seeded value would change
  // the request that was already sent, reload once so the data matches the UI.
  private initFilters(filters: GridFilter[]): void {
    const values = { ...this.filterValues() };
    let seeded = false;

    for (const f of filters) {
      if (!(f.field in values)) {
        const parsed = this.parseDefault(f);
        values[f.field] = parsed;
        this.filterDefaults[f.field] = parsed;
        seeded = true;
      }
      this.loadDropdown(f);
    }

    if (!seeded) return;

    this.filterValues.set(values);

    // Compare what the defaults would send with what extraParams already sent
    const needsReload = filters.some(f => {
      if (f.inputType?.toLowerCase() === 'hidden') return false;

      const wouldSend = this.serializeFilter(f, values[f.field]) ?? '';
      const alreadySent = this.extraParams[f.field];
      const sent = alreadySent === null || alreadySent === undefined ? '' : String(alreadySent);

      return wouldSend !== sent;
    });

    if (needsReload) {
      // Deferred so it doesn't re-enter the reload$ pipeline from inside its own subscribe
      queueMicrotask(() => this.reload());
    }
  }

  private loadDropdown(f: GridFilter): void {
    const name = f.dropdownFunction;
    if (f.inputType?.toLowerCase() !== 'dropdown' || !name || this.loadedDropdowns.has(name)) return;

    const resolver = this.dropdownResolvers[name];
    if (!resolver) {
      console.warn(`No dropdown resolver provided for "${name}".`);
      return;
    }

    this.loadedDropdowns.add(name);

    const result = resolver();

    const source$: Observable<DropdownOption[]> = Array.isArray(result)
      ? of(result)
      : rxFrom(result as Observable<DropdownOption[]> | Promise<DropdownOption[]>);

    source$
      .pipe(
        catchError(() => {
          this.loadedDropdowns.delete(name);
          return of([] as DropdownOption[]);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((options: DropdownOption[]) =>
        this.dropdownOptions.update(o => ({ ...o, [name]: options ?? [] }))
      );
  }
  onFilterChange(filter: GridFilter, value: unknown): void {
    this.filterValues.update(v => ({ ...v, [filter.field]: value }));
    this.filterChange$.next();
  }

  resetFilters(): void {
    this.filterValues.set({ ...this.filterDefaults });
    this.search.set('');
    this.page.set(1);
    this.reload();
  }

  datePickerView(f: GridFilter): 'month' | 'year' {
    return f.format?.toUpperCase() === 'MM' ? 'month' : 'year';
  }

  datePickerFormat(f: GridFilter): string {
    return f.format?.toUpperCase() === 'MM' ? 'mm' : 'yy';   // PrimeNG tokens
  }

  private parseDefault(f: GridFilter): unknown {
    const v = f.defaultValue;
    if (v === null || v === undefined || v === '') return null;

    switch (f.inputType?.toLowerCase()) {
      case 'checkbox':
        return v === '1' || v.toLowerCase() === 'true';
      case 'number':
        return Number(v);
      case 'date': {
        const n = Number(v);
        if (!Number.isFinite(n)) return null;
        return f.format?.toUpperCase() === 'MM' ? new Date(2000, n - 1, 1) : new Date(n, 0, 1);
      }
      default:
        return v;
    }
  }

  private serializeFilter(f: GridFilter, value: unknown): string | null {
    if (value === null || value === undefined || value === '') return null;

    switch (f.inputType?.toLowerCase()) {
      case 'checkbox':
        // checked -> true; unchecked -> omitted (API passes NULL = show all)
        return value === true ? 'true' : null;
      case 'date': {
        if (!(value instanceof Date)) return null;
        return f.format?.toUpperCase() === 'MM'
          ? String(value.getMonth() + 1)
          : String(value.getFullYear());
      }
      default:
        return String(value);
    }
  }

  //END
  public refresh(): void {
    this.reload();
  }
}
