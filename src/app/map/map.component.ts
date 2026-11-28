import { AfterViewInit, Component, OnDestroy, OnInit } from '@angular/core';
import * as L from 'leaflet';
import { GpsService } from '../services/gps/gps.service';
import { IonSearchbar } from '@ionic/angular/standalone';
import { LocalizacaoApiCentralizada } from '../models/localizacaoApiCentralizada.model';
import { LoadingComponent } from '../loading/loading.component';
import { CommonModule } from '@angular/common';
import { forkJoin, interval, startWith, Subscription, switchMap } from 'rxjs';

@Component({
  selector: 'app-leaflet-map',
  templateUrl: './map.component.html',
  styleUrls: ['./map.component.scss'],
  standalone: true,
  imports: [IonSearchbar, LoadingComponent, CommonModule]
})

export class MapComponent implements AfterViewInit, OnInit, OnDestroy {
  private mapa!: L.Map;
  private marcadores: Map<string, L.Marker> = new Map();
  private ultimasPosicoes: Map<string, L.LatLng> = new Map();
  private ultimasAtualizacoes: Map<string, number> = new Map();


  private todasLocalizacoes: LocalizacaoApiCentralizada[] = [];
  private localizacoesFiltradas: LocalizacaoApiCentralizada[] = [];
  private assinaturaAtualizacao!: Subscription;

  readonly INTERVALO_ATUALIZACAO_MS = 50000;
  readonly CENTRO_PADRAO = L.latLng(-22.874935965701876, -43.24541996784035);
  readonly ZOOM_PADRAO = 13;
  readonly URL_TILES = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  isLoading = true;
  linhasBuscadas: string[] = [];

  private readonly iconeOnibus = L.icon({
    iconUrl: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTkdc7eoyo8txn9mVQAAitkBmWuq7jIk1QsPXcAfCAgUMHNCLYxxQ-v9jc&s=10',
    iconSize: [38, 38],
    popupAnchor: [0, -10]
  });

  constructor(private gpsService: GpsService) { }

  ngOnInit(): void {
    this.iniciarAtualizacaoPeriodica();
  }

  ngAfterViewInit(): void {
    this.inicializarMapa();
    this.mostrarLocalizacaoAtual()
  }

  ngOnDestroy(): void {
    this.assinaturaAtualizacao?.unsubscribe();
  }

  private inicializarMapa(): void {
    this.mapa = L.map('map', {
      zoomControl: false
    }).setView(this.CENTRO_PADRAO, this.ZOOM_PADRAO);

    L.tileLayer(this.URL_TILES, {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors',
    }).addTo(this.mapa);

    this.mapa.attributionControl.setPrefix('');
    setTimeout(() => this.mapa.invalidateSize(), 200);
  }

  private iniciarAtualizacaoPeriodica(): void {
    this.assinaturaAtualizacao = interval(this.INTERVALO_ATUALIZACAO_MS)
      .pipe(
        startWith(0),
        //switchMap(() => this.gpsService.getLocalizacoesOnibus(30))
        switchMap(() =>
          forkJoin({
            brt: this.gpsService.getLocalizacoesBrtGtfs(),
            onibus: this.gpsService.getLocalizacoesOnibusGtfs(),
          })
        )
      )
      .subscribe({
        next: ({ brt, onibus }) => {
          console.log('sucesso na busca, brt:', brt);
          this.todasLocalizacoes = [...brt, ...onibus];

          this.isLoading = false;

          if (this.linhasBuscadas) {
            this.localizacoesFiltradas = this.filtrarPorLinha(this.todasLocalizacoes, this.linhasBuscadas);
            this.atualizarMarcadores(this.localizacoesFiltradas);
          }
        },
        error: (erro) => {
          console.error('Erro ao buscar dados de GPS:', erro);
        }
      });
  }

  mostrarLocalizacaoAtual() {
    if (!this.mapa) return;

    this.mapa.locate();

    const baseRadius = 1000;
    let userCircle: L.Circle | null = null;

    const updateCircleRadius = () => {
      if (!userCircle) return;

      const zoom = this.mapa.getZoom();
      const dynamicRadius = baseRadius * Math.pow(2, (10 - zoom));
      userCircle.setRadius(dynamicRadius);
    };

    this.mapa.on('locationfound', (e: L.LocationEvent) => {
      if (userCircle) {
        this.mapa.removeLayer(userCircle);
      }

      userCircle = L.circle(e.latlng, {
        radius: baseRadius,
        color: 'white',
        fillColor: '#1052FC',
        fillOpacity: 1
      }).addTo(this.mapa);

      updateCircleRadius();
    });

    this.mapa.on('zoomend', () => {
      updateCircleRadius();
    });
  }

  onBuscarLinha(evento: any): void {
    const valorBusca = evento.detail.value?.trim();
    this.linhasBuscadas.push(valorBusca);
    console.log('buscar linha ' + valorBusca)

    if (!this.linhasBuscadas) {
      this.localizacoesFiltradas = [];
      this.removerTodosMarcadores();
      return;
    }

    this.localizacoesFiltradas = this.filtrarPorLinha(this.todasLocalizacoes, this.linhasBuscadas);
    this.atualizarMarcadores(this.localizacoesFiltradas);
    this.enquadrarRota(this.localizacoesFiltradas);
    console.log('qtd localizacoes filtradas ' + this.localizacoesFiltradas.length)
  }

  onLimparBusca() {
    this.limparTodosMarcadores();
  }

  private enquadrarRota(localizacoes: LocalizacaoApiCentralizada[]): void {
    if (!localizacoes.length) return;

    const limites = L.latLngBounds(
      localizacoes.map(loc => L.latLng(loc.latitude, loc.longitude))
    );

    this.mapa.fitBounds(limites, { padding: [48, 48], maxZoom: 15 });
  }

  private filtrarPorLinha(localizacoes: LocalizacaoApiCentralizada[], linhas: string[]): LocalizacaoApiCentralizada[] {

    const filtradas = localizacoes.filter(loc =>
      linhas.some(linha => linha.toUpperCase() === loc.servico.toUpperCase())
    );
    console.log('chegou aqui')
    console.log('chegou aqui')
    console.log('chegou aqui')
    const ordenadas = filtradas.sort(
      (a, b) => new Date(b.datetime).getTime() - new Date(a.datetime).getTime()
    );

    return ordenadas.filter(
      (loc, index, self) => index === self.findIndex(outro => outro.id_veiculo === loc.id_veiculo)
    );
  }

  private atualizarMarcadores(localizacoes: LocalizacaoApiCentralizada[]): void {
    const veiculosAtuais = new Set<string>();

    localizacoes.forEach(loc => {
      const idVeiculo = loc.id_veiculo;
      const posicaoAtual = L.latLng(loc.latitude, loc.longitude);

      veiculosAtuais.add(idVeiculo);

      const marcadorExistente = this.marcadores.get(idVeiculo);

      if (marcadorExistente) {
        marcadorExistente.setLatLng(posicaoAtual);
        marcadorExistente.setPopupContent(this.gerarPopup(loc));
      } else {
        const marcador = L.marker(posicaoAtual, {
          icon: this.iconeOnibus,
        }).addTo(this.mapa).bindPopup(this.gerarPopup(loc));

        this.marcadores.set(idVeiculo, marcador);
      }

      this.ultimasPosicoes.set(idVeiculo, posicaoAtual);
      this.ultimasAtualizacoes.set(idVeiculo, Date.now());
    });

    this.removerMarcadoresAntigos(veiculosAtuais);
  }

  private limparTodosMarcadores(): void {
    this.marcadores.forEach(marcador => {
      this.mapa.removeLayer(marcador);
    });
    this.marcadores.clear();
    this.localizacoesFiltradas = [];
  }

  private removerMarcadoresAntigos(ordensAtuais: Set<string>): void {
    const LIMITE_MS = 2 * 60 * 1000; // 2 minutos
    const agora = Date.now();

    this.marcadores.forEach((marcador, ordem) => {
      const ultimaAtualizacao = this.ultimasAtualizacoes.get(ordem);

      if (!ultimaAtualizacao || (agora - ultimaAtualizacao > LIMITE_MS)) {
        this.mapa.removeLayer(marcador);
        this.marcadores.delete(ordem);
        this.ultimasPosicoes.delete(ordem);
        this.ultimasAtualizacoes.delete(ordem);
      }
    });
  }

  private removerTodosMarcadores(): void {
    this.marcadores.forEach((marcador) => {
      this.mapa.removeLayer(marcador);
    });
    this.marcadores.clear();
    this.ultimasPosicoes.clear();
  }

  private gerarPopup(loc: LocalizacaoApiCentralizada): string {
    return `<div>
        <strong>Número:</strong> ${loc.id_veiculo}<br>
        <strong>Linha:</strong> ${loc.servico}<br>
        <strong>Velocidade:</strong> ${loc.velocidade} km/h<br>
      </div>`;
  }
}