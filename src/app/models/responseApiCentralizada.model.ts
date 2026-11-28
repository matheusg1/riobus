import { LocalizacaoApiCentralizada } from "./localizacaoApiCentralizada.model";

export interface ResponseApiCentralizada{
    minuto_utc: string;
    data: LocalizacaoApiCentralizada[];
}