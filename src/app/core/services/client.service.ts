
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map, Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AgencyApiResponse, SaveSpliAgencyRequest, SpliAgency } from '../interface/client/client.models';

@Injectable({
  providedIn: 'root'
})
export class SpliAgencyService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/api/Agency`;

  // ==================== Get Agency By ID ====================
  getById(agencyId: number): Observable<SpliAgency> {
    return this.http.get<AgencyApiResponse<SpliAgency> | SpliAgency>(`${this.apiUrl}/${agencyId}`).pipe(
      map(response => {
        const result = response as AgencyApiResponse<SpliAgency>;
        if ('success' in result && result.success === false) {
          throw new Error(result.message || 'Unable to load Agency.');
        }

        const agency = 'data' in result ? result.data : response as SpliAgency;
        if (!agency) throw new Error('Agency details not found.');

        const record = agency as unknown as Record<string, unknown>;
        return {
          agencyId: Number(record['agencyId'] ?? record['agencyID'] ?? record['AgencyID'] ?? 0),
          agencyName: String(record['agencyName'] ?? record['AgencyName'] ?? '')
        };
      })
    );
  }

  // ==================== Add / Update Agency ====================
  save(request: SaveSpliAgencyRequest): Observable<AgencyApiResponse<unknown>> {
    return this.http.post<AgencyApiResponse<unknown>>(this.apiUrl, request);
  }

  // ==================== Soft Delete Agency ====================
  delete(agencyId: number): Observable<AgencyApiResponse<unknown>> {
    return this.http.delete<AgencyApiResponse<unknown>>(`${this.apiUrl}/${agencyId}`);
  }
}
