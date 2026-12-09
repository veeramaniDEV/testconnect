import { Injectable } from '@angular/core';
import * as ExcelJS from 'exceljs';

export interface ExcelExportColumn<T> {
    header: string;
    key: keyof T & string;
    width?: number;
    type?: 'text' | 'number' | 'date' | 'phone';
}

export interface ExcelExportOptions<T> {
    fileName: string;
    sheetName?: string;
    columns: ExcelExportColumn<T>[];
    data: T[];
}

@Injectable({
    providedIn: 'root'
})
export class ExcelExportService {
    // Exports reusable Excel files with CONNECT standard formatting.
    async export<T extends object>(options: ExcelExportOptions<T>): Promise<void> {
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet(options.sheetName ?? 'Data');

        worksheet.columns = options.columns.map(column => ({
            header: column.header,
            key: column.key,
            width: column.width ?? 20
        }));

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
            cell.alignment = { vertical: 'middle' };
        });

        options.data.forEach(item => {
            const row = worksheet.addRow(
                options.columns.map(column => {
                    const value = item[column.key];

                    if (value === null || value === undefined || value === '') {
                        return null;
                    }

                    switch (column.type) {
                        case 'phone':
                            return String(value).replace(/\D/g, '');

                        case 'number': {
                            const number = Number(value);
                            return Number.isFinite(number) ? number : null;
                        }

                        case 'date': {
                            if (value instanceof Date) return value;

                            const date = new Date(String(value));
                            return Number.isNaN(date.getTime()) ? null : date;
                        }

                        default:
                            return String(value);
                    }
                })
            );

            options.columns.forEach((column, index) => {
                const cell = row.getCell(index + 1);
                const value = cell.value;

                cell.font = { name: 'Calibri', size: 10 };
                cell.alignment = { vertical: 'middle' };

                switch (column.type) {
                    case 'phone':
                        cell.numFmt = '@';
                        break;

                    case 'number':
                        if (typeof value === 'number') {
                            cell.numFmt = Number.isInteger(value) ? '0' : '#,##0.00';
                        }
                        break;

                    case 'date':
                        cell.numFmt = 'mm/dd/yyyy';
                        break;

                    default:
                        cell.numFmt = '@';
                        break;
                }
            });
        });

        worksheet.views = [{ state: 'frozen', ySplit: 1 }];

        const buffer = await workbook.xlsx.writeBuffer();

        const blob = new Blob(
            [new Uint8Array(buffer)],
            {
                type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            }
        );

        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');

        link.href = url;
        link.download = options.fileName.endsWith('.xlsx')
            ? options.fileName
            : `${options.fileName}.xlsx`;

        document.body.appendChild(link);
        link.click();
        link.remove();

        URL.revokeObjectURL(url);
    }
}
