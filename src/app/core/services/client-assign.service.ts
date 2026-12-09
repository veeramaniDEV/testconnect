import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ClientAssignOption, ClientAssignment, SaveClientAssignmentRequest, ClientAssignApiResponse } from '../interface/client-assign.models';

type ApiRecord = Record<string, unknown>;

@Injectable({ providedIn: 'root' })
export class ClientAssignService {
    private readonly http = inject(HttpClient);
    private readonly baseUrl = environment.apiBaseUrl;
    private readonly apiUrl = `${this.baseUrl}/api/client-process-managers`;

    // ==================== Dropdown APIs ====================
    getClients(userId: number): Observable<ClientAssignOption[]> {
        const params = new HttpParams().set('userId', String(userId)).set('active', 'true');

        return this.http.get<unknown>(`${this.baseUrl}/api/user-client-assignments`, { params }).pipe(
            map(response => {
                const records = this.getRecords(response);
                const clients = records.flatMap(record => {
                    const nestedClients = record['clients'];
                    if (!Array.isArray(nestedClients)) return [];

                    return nestedClients.flatMap(client => {
                        if (!client || typeof client !== 'object') return [];

                        const item = client as ApiRecord;
                        const id = Number(item['id']);
                        const name = String(item['name'] ?? '').trim();

                        if (!Number.isSafeInteger(id) || id <= 0 || !name) return [];
                        return [{ label: name, value: id }];
                    });
                });

                return Array.from(new Map(clients.map(client => [client.value, client])).values());
            })
        );
    }

    getUsers(): Observable<ClientAssignOption[]> {
        return this.http.get<unknown>(`${this.baseUrl}/api/users`).pipe(
            map(response => this.toOptions(response, ['user_ID', 'userId'], ['fullName']))
        );
    }

    getProcesses(clientId: number): Observable<ClientAssignOption[]> {
        const params = new HttpParams().set('includeInactive', 'false');

        return this.http.get<unknown>(`${this.baseUrl}/api/clients/${clientId}/processes`, { params }).pipe(
            map(response => this.toOptions(response, ['compiledId', 'processId', 'id'], ['process', 'processName']))
        );
    }

    getReportingManagers(clientId: number): Observable<ClientAssignOption[]> {
        const params = new HttpParams().set('ClientID', String(clientId));

        return this.http.get<unknown>(`${this.baseUrl}/api/users/managers`, { params }).pipe(
            map(response => this.toOptions(response, ['userId'], ['fullName']))
        );
    }

    // ==================== Assignment APIs ====================
    getAssignments(flow: 'user' | 'client', id: number): Observable<ClientAssignment[]> {
        const params = new HttpParams()
            .set(flow === 'user' ? 'userId' : 'clientId', String(id))
            .set('active', 'true');

        return this.http.get<unknown>(this.apiUrl, { params }).pipe(
            map(response => this.getRecords(response).map(item => this.toAssignment(item)))
        );
    }

    getById(id: number): Observable<ClientAssignment> {
        return this.http.get<unknown>(`${this.apiUrl}/${id}`).pipe(
            map(response => {
                const item = this.unwrap(response);
                if (!item || typeof item !== 'object' || Array.isArray(item)) {
                    throw new Error('Assignment details not found.');
                }
                return this.toAssignment(item as ApiRecord);
            })
        );
    }

    save(request: SaveClientAssignmentRequest): Observable<ClientAssignApiResponse<unknown> | null> {
        return this.http.post<ClientAssignApiResponse<unknown> | null>(this.apiUrl, request);
    }

    delete(id: number): Observable<ClientAssignApiResponse<unknown> | null> {
        return this.http.delete<ClientAssignApiResponse<unknown> | null>(`${this.apiUrl}/${id}`);
    }

    // ==================== Response Helpers ====================
    private unwrap(value: unknown): unknown {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return value;

        const root = value as ApiRecord;
        if (root['success'] === false) {
            throw new Error(String(root['message'] ?? 'API request failed.'));
        }
        return 'data' in root ? root['data'] : value;
    }

    private getRecords(response: unknown): ApiRecord[] {
        const data = this.unwrap(response);
        const items = Array.isArray(data) ? data :
            data && typeof data === 'object'
                ? (data as ApiRecord)['items'] ?? (data as ApiRecord)['records'] ?? []
                : [];

        return Array.isArray(items)
            ? items.filter((item): item is ApiRecord => !!item && typeof item === 'object' && !Array.isArray(item))
            : [];
    }

    private toOptions(response: unknown, idKeys: string[], labelKeys: string[]): ClientAssignOption[] {
        return this.getRecords(response).flatMap(item => {
            const id = this.pick(item, idKeys);
            const label = this.pick(item, labelKeys);
            const numericId = Number(id);

            return Number.isSafeInteger(numericId) && numericId > 0 && label != null
                ? [{ label: String(label), value: numericId }]
                : [];
        });
    }

    private toAssignment(item: ApiRecord): ClientAssignment {
        return {
            id: Number(this.pick(item, ['id', 'assignmentId']) ?? 0),
            userId: Number(this.pick(item, ['userId']) ?? 0),
            userName: String(this.pick(item, ['userName']) ?? ''),
            clientId: Number(this.pick(item, ['clientId']) ?? 0),
            clientName: String(this.pick(item, ['clientName']) ?? ''),
            processId: Number(this.pick(item, ['processId']) ?? 0),
            processName: String(this.pick(item, ['processName']) ?? ''),
            managerUserId: Number(this.pick(item, ['managerUserId', 'reportingManagerId']) ?? 0),
            reportingManagerName: String(this.pick(item, ['managerName', 'reportingManagerName']) ?? '')
        };
    }

    private pick(item: ApiRecord, keys: string[]): unknown {
        for (const key of keys) {
            const actual = Object.keys(item).find(k =>
                k.replace(/_/g, '').toLowerCase() === key.replace(/_/g, '').toLowerCase()
            );
            if (actual && item[actual] !== null && item[actual] !== undefined) return item[actual];
        }
        return null;
    }
}
