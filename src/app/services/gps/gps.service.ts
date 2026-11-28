import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { transit_realtime } from 'gtfs-realtime-bindings';
import { environment } from 'src/environments/environment';
import { LocalizacaoApiCentralizada } from 'src/app/models/localizacaoApiCentralizada.model';
import { ResponseApiCentralizada } from 'src/app/models/responseApiCentralizada.model';
import routesJson from 'src/data/routes.json';

interface RotaGtfs {
  route_id: string | number;
  route_short_name: string | number;
}

@Injectable({
  providedIn: 'root'
})
export class GpsService {

  private readonly apiUrlOnibus = environment.apiUrlOnibus;
  private readonly apiUrlBrtGtfs = environment.apiUrlBrtGtfs;
  private readonly apiUrlOnibusGtfs = environment.apiUrlOnibusGtfs;

  private readonly rotasPorId = new Map<string, string>(
    (routesJson as RotaGtfs[]).map((rota) => [
      String(rota.route_id),
      String(rota.route_short_name),
    ])
  );

  private readonly linhasPorNome = new Map<string, string>(
    (routesJson as RotaGtfs[]).map((rota) => {
      const nome = String(rota.route_short_name).trim();
      return [nome.toUpperCase(), nome];
    })
  );

  encontrarNomeLinha(termo: string): string | null {
    const nome = termo.trim().toUpperCase();
    if (!nome) return null;

    return this.linhasPorNome.get(nome) ?? null;
  }

  constructor(private http: HttpClient) { }

  getLocalizacoesOnibus(segundosAtras: number): Observable<LocalizacaoApiCentralizada[]> {
    const url = `${this.apiUrlOnibus}`;

    return this.http.get<ResponseApiCentralizada>(url, { params: { limit: 5000 } }).pipe(
      map((resposta) => resposta.data ?? []),
    );
  }

  getLocalizacoesOnibusGtfs(): Observable<LocalizacaoApiCentralizada[]> {
    return this.http
      .get(this.apiUrlOnibusGtfs, { responseType: 'arraybuffer' })
      .pipe(
        map((buffer) => this.mapearFeedGtfsParaLocalizacoes(buffer, 'onibus', 'onibus'))
      );
  }

  getLocalizacoesBrtGtfs(): Observable<LocalizacaoApiCentralizada[]> {
    return this.http
      .get(this.apiUrlBrtGtfs, { responseType: 'arraybuffer' })
      .pipe(
        map((buffer) => this.mapearFeedGtfsParaLocalizacoes(buffer, 'brt', 'brt'))
      );
  }

  private mapearFeedGtfsParaLocalizacoes(
    buffer: ArrayBuffer,
    sistema: string,
    modo: string
  ): LocalizacaoApiCentralizada[] {
    const feed = transit_realtime.FeedMessage.decode(new Uint8Array(buffer));
    const headerTimestamp = this.timestampParaIso(feed.header?.timestamp);

    return (feed.entity ?? [])
      .filter((entity) => !!entity.vehicle?.position)
      .map((entity) => this.entityGtfsParaLocalizacao(entity, sistema, modo, headerTimestamp));
  }

  private entityGtfsParaLocalizacao(
    entity: transit_realtime.IFeedEntity,
    sistema: string,
    modo: string,
    headerTimestamp: string
  ): LocalizacaoApiCentralizada {
    const vehicle = entity.vehicle!;
    const trip = vehicle.trip;
    const position = vehicle.position!;
    const routeId = trip?.routeId ? String(trip.routeId) : '';
    const directionId = trip?.directionId ?? null;
    const timestampIso = this.timestampParaIso(vehicle.timestamp) || headerTimestamp;
    const velocidadeMs = position.speed ?? 0;

    return {
      id_veiculo: vehicle.vehicle?.id || entity.id || '',
      fornecedor: 'gtfs-rt',
      sistema,
      modo,
      servico: routeId ? (this.rotasPorId.get(routeId) ?? '') : '',
      sentido: this.mapearSentido(directionId),
      latitude: position.latitude ?? 0,
      longitude: position.longitude ?? 0,
      velocidade: Number((velocidadeMs * 3.6).toFixed(1)),
      direcao: position.bearing ?? 0,
      route_id: routeId,
      trip_id: trip?.tripId ? String(trip.tripId) : '',
      shape_id: '',
      datetime: timestampIso,
      datetime_servidor: headerTimestamp || timestampIso,
      id_equipamento: null,
      sequencial_equipamento: null,
      fonte_posicao: null,
      fonte_velocidade: null,
      qualidade_sinal: null,
      altitude: null,
      quantidade_satelites: null,
      hdop: null,
      vdop: null,
      pdop: null,
      id_registro: null,
      datetime_envio: null,
      id_viagem_planejada: null,
      direction_id: directionId,
    };
  }

  private mapearSentido(directionId: number | null | undefined): string {
    if (directionId === 0) return 'I';
    if (directionId === 1) return 'V';
    return '';
  }

  private timestampParaIso(timestamp: unknown): string {
    if (timestamp == null) return '';
    const segundos = typeof timestamp === 'number'
      ? timestamp
      : Number(String(timestamp));
    if (!Number.isFinite(segundos) || segundos <= 0) return '';
    return new Date(segundos * 1000).toISOString();
  }

  formatarISO = (data: Date): string => {
    return data.toISOString();
  };
}