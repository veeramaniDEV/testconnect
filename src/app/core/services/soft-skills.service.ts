import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../environments/environment';
import {
  SaveSoftSkillsArchiveRequest,
  SoftSkillsArchive
} from '../interface/soft-skills-archives.models';

import { SoftSkillsSidebarRecord } from '../../layouts/data/soft-skills-sidebar.mapper';
import { SoftSkillsDashboardResponse, UserLookupDto } from '../../features/learn-hub/soft-skills-dashboard/soft-skills-dashboard';
import { ServiceResultInfo, SoftSkillsModule, SoftSkillsModuleRequest, SoftSkillsModuleSaveResponse, SoftSkillsProcess, SoftSkillsProcessRequest, SoftSkillsProcessSaveResponse, SoftSkillsSlide, SoftSkillsSubprocess, SoftSkillsSubprocessRequest, SoftSkillsSubprocessSaveResponse } from '../../features/learn-hub/training-setting/training-setting';
import { SoftSkillsVideoDetails, VideoCompletionProgress, VideoHeartbeatRequest, VideoPlaybackToken, VideoPlaybackValidation, VideoTokenRequest } from '../../features/learn-hub/soft-skills-tracked-video/soft-skills-tracked-video';

@Injectable({
  providedIn: 'root'
})
export class SoftSkillsService {

  private readonly http = inject(HttpClient);

  private readonly apiUrl = `${environment.apiBaseUrl}/api/SoftSkills`;

  // PROCESS

  getProcesses(): Observable<ServiceResultInfo<SoftSkillsProcess[]>> {
    return this.http.get<ServiceResultInfo<SoftSkillsProcess[]>>(
      `${this.apiUrl}/processes`
    );
  }

  saveProcess(
    request: SoftSkillsProcessRequest
  ): Observable<ServiceResultInfo<SoftSkillsProcessSaveResponse>> {
    return this.http.post<ServiceResultInfo<SoftSkillsProcessSaveResponse>>(
      `${this.apiUrl}/processes`,
      request
    );
  }

  // MODULE

  getModules(): Observable<ServiceResultInfo<SoftSkillsModule[]>> {
    return this.http.get<ServiceResultInfo<SoftSkillsModule[]>>(
      `${this.apiUrl}/modules`
    );
  }

  saveModule(
    request: SoftSkillsModuleRequest
  ): Observable<ServiceResultInfo<SoftSkillsModuleSaveResponse>> {
    return this.http.post<ServiceResultInfo<SoftSkillsModuleSaveResponse>>(
      `${this.apiUrl}/modules`,
      request
    );
  }

  // SUBPROCESS

  getSubprocesses(): Observable<ServiceResultInfo<SoftSkillsSubprocess[]>> {
    return this.http.get<ServiceResultInfo<SoftSkillsSubprocess[]>>(
      `${this.apiUrl}/subprocesses`
    );
  }

  getModulesByProcess(
    processId: number
  ): Observable<ServiceResultInfo<SoftSkillsModule[]>> {
    return this.http.get<ServiceResultInfo<SoftSkillsModule[]>>(
      `${this.apiUrl}/subprocesses/modules/${processId}`
    );
  }

  saveSubprocess(
    request: SoftSkillsSubprocessRequest
  ): Observable<ServiceResultInfo<SoftSkillsSubprocessSaveResponse>> {
    return this.http.post<ServiceResultInfo<SoftSkillsSubprocessSaveResponse>>(
      `${this.apiUrl}/subprocesses`,
      request
    );
  }

  getSidebar(): Observable<
    ServiceResultInfo<SoftSkillsSidebarRecord[]>
  > {
    return this.http.get<
      ServiceResultInfo<SoftSkillsSidebarRecord[]>
    >(`${this.apiUrl}/sidebar`);
  }

  getEmailEtiquetteSlides(): Observable<ServiceResultInfo<SoftSkillsSlide[]>> {
    return this.http.get<ServiceResultInfo<SoftSkillsSlide[]>>(
      `${this.apiUrl}/email-etiquette/slides`
    );
  }

  getUsaIntroductionSlides(): Observable<
    ServiceResultInfo<SoftSkillsSlide[]>
  > {
    return this.http.get<
      ServiceResultInfo<SoftSkillsSlide[]>
    >(`${this.apiUrl}/usa-introduction/slides`);
  }

  deleteProcess(vId: number): Observable<ServiceResultInfo<unknown>> {
    return this.http.delete<ServiceResultInfo<unknown>>(
      `${this.apiUrl}/processes/${vId}`
    );
  }

  deleteModule(vId: number): Observable<ServiceResultInfo<unknown>> {
    return this.http.delete<ServiceResultInfo<unknown>>(
      `${this.apiUrl}/modules/${vId}`
    );
  }

  deleteSubprocess(vId: number): Observable<ServiceResultInfo<unknown>> {
    return this.http.delete<ServiceResultInfo<unknown>>(
      `${this.apiUrl}/subprocesses/${vId}`
    );
  }

  // VIDEO DETAILS
  getVideoDetails(vId: number): Observable<ServiceResultInfo<SoftSkillsVideoDetails>> {
    return this.http.get<
      ServiceResultInfo<SoftSkillsVideoDetails>
    >(`${this.apiUrl}/videos/${vId}`);
  }

  // START PLAYBACK SESSION
  startVideoPlayback(
    vId: number,
    duration: number
  ): Observable<ServiceResultInfo<VideoPlaybackToken>> {
    return this.http.post<
      ServiceResultInfo<VideoPlaybackToken>
    >(
      `${this.apiUrl}/videos/playback/start`,
      { vId, duration }
    );
  }

  // UPDATE PLAYBACK HEARTBEAT
  updateVideoPlayback(
    request: VideoHeartbeatRequest
  ): Observable<ServiceResultInfo<VideoPlaybackValidation>> {
    return this.http.post<
      ServiceResultInfo<VideoPlaybackValidation>
    >(
      `${this.apiUrl}/videos/playback/heartbeat`,
      request
    );
  }

  // COMPLETE PLAYBACK
  completeVideoPlayback(
    request: VideoTokenRequest
  ): Observable<ServiceResultInfo<VideoCompletionProgress>> {
    return this.http.post<
      ServiceResultInfo<VideoCompletionProgress>
    >(
      `${this.apiUrl}/videos/playback/complete`,
      request
    );
  }

  // REGISTER POLICY VIOLATION
  reportVideoViolation(
    request: VideoTokenRequest
  ): Observable<ServiceResultInfo<VideoPlaybackValidation>> {
    return this.http.post<
      ServiceResultInfo<VideoPlaybackValidation>
    >(
      `${this.apiUrl}/videos/playback/violation`,
      request
    );
  }

  // GET COMPLETION PROGRESS
  getVideoProgress(): Observable<
    ServiceResultInfo<VideoCompletionProgress>
  > {
    return this.http.get<
      ServiceResultInfo<VideoCompletionProgress>
    >(
      `${this.apiUrl}/videos/certificate/progress`
    );
  }

  downloadVideoCertificate(): Observable<Blob> {
    return this.http.get(
      `${this.apiUrl}/certificate/download`,
      {
        responseType: 'blob'
      }
    );
  }

  getDashboard(userId?: number): Observable<ServiceResultInfo<SoftSkillsDashboardResponse>> {
    let params = new HttpParams();

    if (userId !== undefined) {
      params = params.set('userId', userId.toString());
    }

    return this.http.get<
      ServiceResultInfo<SoftSkillsDashboardResponse>
    >(
      `${this.apiUrl}/dashboard`,
      { params }
    );
  }

  // ==================== SOFT SKILLS ARCHIVES ====================

  private readonly archivesUrl = `${this.apiUrl}/archives`;

  getArchives(): Observable<SoftSkillsArchive[]> {
    return this.http.get<unknown>(this.archivesUrl).pipe(
      map(response => {
        const payload = this.unwrapArchiveResponse(response);
        const rows = Array.isArray(payload) ? payload : this.getArchiveList(payload);
        return rows.map(item => this.toArchive(item));
      })
    );
  }

  getArchiveById(downId: number): Observable<SoftSkillsArchive> {
    return this.http.get<unknown>(`${this.archivesUrl}/${downId}`).pipe(
      map(response => this.toArchive(this.unwrapArchiveResponse(response)))
    );
  }

saveArchive(request: SaveSoftSkillsArchiveRequest): Observable<unknown> {
  const formData = new FormData();

  formData.append('DownId', String(request.downId));
  formData.append('MeetingName', request.meetingName);
  formData.append('SubjectName', request.subjectName);
  formData.append('OrderNo', String(request.orderNo));
  formData.append('Notes', request.notes ?? '');
  formData.append('Active', String(request.active));
  formData.append('File', request.file, request.file.name);

  return this.http.post<unknown>(`${this.apiUrl}/archives`, formData);
}
  deleteArchive(downId: number): Observable<unknown> {
    return this.http.delete<unknown>(`${this.archivesUrl}/${downId}`);
  }

  uploadArchiveFile(downId: number, file: File): Observable<unknown> {
    const form = new FormData();
    form.append('file', file, file.name);

    return this.http.put<unknown>(`${this.archivesUrl}/${downId}/file`, form);
  }

  getArchiveFile(downId: number, download = false): Observable<Blob> {
    const params = download ? new HttpParams().set('download', 'true') : undefined;

    return this.http.get(`${this.archivesUrl}/${downId}/file`, {
      params,
      responseType: 'blob'
    });
  }

  getSavedArchiveId(response: unknown): number | null {
    const record = this.asArchiveRecord(this.unwrapArchiveResponse(response));
    const value = record?.['downId'] ?? record?.['DownId'] ?? record?.['id'] ?? record?.['Id'];
    const id = Number(value);

    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }

  archiveErrorMessage(response: unknown, fallback: string): string | null {
    const record = this.asArchiveRecord(response);

    if (record?.['success'] !== false) return null;

    return typeof record['message'] === 'string' ? record['message'] : fallback;
  }

  // ==================== ARCHIVES RESPONSE HELPERS ====================

  private unwrapArchiveResponse(value: unknown): unknown {
    const record = this.asArchiveRecord(value);
    return record && 'data' in record ? record['data'] : value;
  }

  private getArchiveList(value: unknown): unknown[] {
    const record = this.asArchiveRecord(value);
    const items = record?.['items'] ?? record?.['records'] ?? record?.['results'];

    return Array.isArray(items) ? items : [];
  }


  private toArchive(value: unknown): SoftSkillsArchive {
    const item = this.asArchiveRecord(value) ?? {};

    return {
      downId: Number(item['downId'] ?? 0),
      meetingName: String(item['meetingName'] ?? ''),
      subjectName: String(item['subjectName'] ?? ''),
      fileName: String(item['fileName'] ?? ''),
      orderNo: Number(item['orderNo'] ?? 0),
      createdDate: item['createdDate'] == null ? null : String(item['createdDate']),
      createdBy: String(item['createdBy'] ?? ''),
      notes: item['notes'] == null ? null : String(item['notes']),
      active: Number(item['active'] ?? 0),
      hasFile: item['hasFile'] === true
    };
  }

  private asArchiveRecord(value: unknown): Record<string, unknown> | null {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? value as Record<string, unknown>
      : null;
  }

}
