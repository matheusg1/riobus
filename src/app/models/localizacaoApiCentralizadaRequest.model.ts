export interface LocalizacaoApiCentralizadaRequest {
    minuto_utc: string | null;
    sistema: string | null;
    modo: string;
    fornecedor: string | null;
    id_veiculo: string | null;
    servico: string | null;
    limit: number | null; // máximo: 500 minimo: 1
    cursor: string | null; // cursor para paginação
}