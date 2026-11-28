import { AfterViewInit, Component, OnDestroy, OnInit } from '@angular/core';
import * as L from 'leaflet';
import { GpsService } from '../services/gps/gps.service';
import { AnimationController, IonSearchbar, IonFabButton, IonPopover, IonList, IonItem, ToastController, IonIcon } from '@ionic/angular/standalone';
import { LocalizacaoApiCentralizada } from '../models/localizacaoApiCentralizada.model';
import { LoadingComponent } from '../loading/loading.component';
import { CommonModule } from '@angular/common';
import { forkJoin, interval, startWith, Subscription, switchMap } from 'rxjs';

@Component({
  selector: 'app-leaflet-map',
  templateUrl: './map.component.html',
  styleUrls: ['./map.component.scss'],
  standalone: true,
  imports: [IonSearchbar, IonFabButton, IonPopover, IonList, IonItem, LoadingComponent, CommonModule, IonIcon]
})

export class MapComponent implements AfterViewInit, OnInit, OnDestroy {
  private mapa!: L.Map;
  private camadaTiles!: L.TileLayer;
  private indiceTiles = 0;
  private marcadores: Map<string, L.Marker> = new Map();
  private ultimasPosicoes: Map<string, L.LatLng> = new Map();
  private ultimasAtualizacoes: Map<string, number> = new Map();


  private todasLocalizacoes: LocalizacaoApiCentralizada[] = [];
  private localizacoesFiltradas: LocalizacaoApiCentralizada[] = [];
  private assinaturaAtualizacao!: Subscription;

  readonly INTERVALO_ATUALIZACAO_MS = 50000;
  readonly CENTRO_PADRAO = L.latLng(-22.9056, -43.1781);
  readonly ZOOM_PADRAO = 11;
  
  //readonly TILES_STANDARD = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  readonly TILES_LIGHT = 'https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png'; // light
  readonly TILES_DARK = 'https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png'; // dark
  readonly TILES_SATELLITE = 'https://tiles.stadiamaps.com/tiles/alidade_satellite/{z}/{x}/{y}{r}.png'; // satellite
  readonly ALL_TILES = [this.TILES_LIGHT, this.TILES_DARK, this.TILES_SATELLITE];


  isLoading = true;
  linhasBuscadas: string[] = [];
  private readonly coresLinha = ['#F75900', '#1D4ED8', '#DB2777', '#047857', '#6D28D9'];
  private corPorLinha = new Map<string, string>();

  constructor(
    private gpsService: GpsService,
    private toastController: ToastController,
  ) { }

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

  onChangeTiles(): void {
    this.indiceTiles = (this.indiceTiles + 1) % this.ALL_TILES.length;
    this.camadaTiles.setUrl(this.ALL_TILES[this.indiceTiles]);
  }

  private inicializarMapa(): void {
    this.mapa = L.map('map', {
      zoomControl: false
    }).setView(this.CENTRO_PADRAO, this.ZOOM_PADRAO);

    this.camadaTiles = L.tileLayer(this.ALL_TILES[this.indiceTiles], {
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

  async onBuscarLinha(evento: CustomEvent<{ value?: string | null }>): Promise<void> {
    const valorBusca = evento.detail.value?.trim();

    if (this.linhasBuscadas.length >= 5) {

      const toast = await this.toastController.create({
        message: 'Você pode adicionar no máximo 5 linhas',
        duration: 2000,
        position: 'bottom',
        cssClass: 'toast-limite'
      });
      await toast.present();
      return;
    }

    if (!valorBusca || this.linhasBuscadas.length > 5) {
      return;
    }

    this.limparTextoBusca(evento);

    const linha = this.gpsService.encontrarNomeLinha(valorBusca);
    if (!linha || this.linhasBuscadas.includes(linha)) {
      return;
    }

    this.linhasBuscadas.push(linha);
    this.reservarCor(linha);

    this.localizacoesFiltradas = this.filtrarPorLinha(this.todasLocalizacoes, this.linhasBuscadas);
    this.atualizarMarcadores(this.localizacoesFiltradas);
    this.enquadrarRota(this.localizacoesFiltradas);
  }

  onLimparTudo(): void {
    this.linhasBuscadas = [];
    this.corPorLinha.clear();
    this.removerTodosMarcadores();
  }

  private limparTextoBusca(evento: Event): void {
    const searchbar = evento.target as HTMLIonSearchbarElement | null;
    if (!searchbar) return;

    searchbar.value = '';
  }

  onLimparBusca(event: Event) {
    this.limparTextoBusca(event);
  }

  onRemoverLinha(linha: string) {
    this.linhasBuscadas = this.linhasBuscadas.filter(l => l !== linha);
    this.corPorLinha.delete(linha);
    this.localizacoesFiltradas = this.filtrarPorLinha(this.todasLocalizacoes, this.linhasBuscadas);
    this.removerMarcadoresForaDoFiltro();
    this.enquadrarRota(this.localizacoesFiltradas);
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

    const ordenadas = filtradas.sort(
      (a, b) => new Date(b.datetime).getTime() - new Date(a.datetime).getTime()
    );

    return ordenadas.filter(
      (loc, index, self) => index === self.findIndex(outro => outro.id_veiculo === loc.id_veiculo)
    );
  }

  private atualizarMarcadores(localizacoes: LocalizacaoApiCentralizada[]): void {
    localizacoes.forEach(loc => {
      const idVeiculo = loc.id_veiculo;
      const posicaoAtual = L.latLng(loc.latitude, loc.longitude);

      const marcadorExistente = this.marcadores.get(idVeiculo);
      const icone = this.iconeSeta(loc.direcao, this.corDaLinha(loc.servico));

      if (marcadorExistente) {
        marcadorExistente.setLatLng(posicaoAtual);
        marcadorExistente.setIcon(icone);
        marcadorExistente.setPopupContent(this.gerarPopup(loc));
      } else {
        const marcador = L.marker(posicaoAtual, {
          icon: icone,
        }).addTo(this.mapa).bindPopup(this.gerarPopup(loc));

        this.marcadores.set(idVeiculo, marcador);
      }

      this.ultimasPosicoes.set(idVeiculo, posicaoAtual);
      this.ultimasAtualizacoes.set(idVeiculo, Date.now());
    });

    this.removerMarcadoresAntigos();
  }

  private removerMarcadoresForaDoFiltro(): void {
    const idsMantidos = new Set(this.localizacoesFiltradas.map(loc => loc.id_veiculo));

    this.marcadores.forEach((_, idVeiculo) => {
      if (!idsMantidos.has(idVeiculo)) {
        this.removerMarcador(idVeiculo);
      }
    });
  }

  private removerMarcadoresAntigos(): void {
    const LIMITE_MS = 2 * 60 * 1000;
    const agora = Date.now();

    this.marcadores.forEach((_, idVeiculo) => {
      const ultimaAtualizacao = this.ultimasAtualizacoes.get(idVeiculo);
      if (!ultimaAtualizacao || agora - ultimaAtualizacao > LIMITE_MS) {
        this.removerMarcador(idVeiculo);
      }
    });
  }

  private removerTodosMarcadores(): void {
    this.marcadores.forEach((_, idVeiculo) => this.removerMarcador(idVeiculo));
    this.localizacoesFiltradas = [];
  }

  private removerMarcador(idVeiculo: string): void {
    const marcador = this.marcadores.get(idVeiculo);
    if (!marcador) return;

    this.mapa.removeLayer(marcador);
    this.marcadores.delete(idVeiculo);
    this.ultimasPosicoes.delete(idVeiculo);
    this.ultimasAtualizacoes.delete(idVeiculo);
  }

  corDaLinha(linha: string): string {
    const direta = this.corPorLinha.get(linha);
    if (direta) return direta;

    const chave = linha.trim().toUpperCase();
    for (const [nome, cor] of this.corPorLinha) {
      if (nome.toUpperCase() === chave) return cor;
    }

    return this.coresLinha[0];
  }

  estiloLinha(linha: string): Record<string, string> {
    const cor = this.corDaLinha(linha);
    return {
      '--background': cor,
      '--background-activated': cor,
      '--background-focused': cor,
      '--background-hover': cor,
    };
  }

  private reservarCor(linha: string): void {
    if (this.corPorLinha.has(linha)) return;

    const usadas = new Set(this.corPorLinha.values());
    const cor = this.coresLinha.find((candidata) => !usadas.has(candidata)) ?? this.coresLinha[0];
    this.corPorLinha.set(linha, cor);
  }

  private iconeSeta(direcao: number, cor: string): L.DivIcon {
    const angulo = this.normalizarAngulo(direcao);

    return L.divIcon({
      className: 'marcador-seta',
      iconSize: [32, 32],
      iconAnchor: [16, 16],
      popupAnchor: [0, -18],
      html: `<div class="seta" style="transform: rotate(${angulo}deg)">
        <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
          <path d="M16 3 L27 28 L16 22 L5 28 Z" fill="${cor}" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/>
        </svg>
      </div>`,
    });
  }

  private normalizarAngulo(direcao: number): number {
    if (!Number.isFinite(direcao)) {
      return 0;
    }

    return ((direcao % 360) + 360) % 360;
  }

  private gerarPopup(loc: LocalizacaoApiCentralizada): string {
    return `<div>
        <strong>Número:</strong> ${loc.id_veiculo}<br>
        <strong>Linha:</strong> ${loc.servico}<br>
        <strong>Velocidade:</strong> ${loc.velocidade} km/h<br>
      </div>`;
  }
}