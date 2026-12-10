import type { Signal } from "./rules";

function foldSimple(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

// High-coverage INE Spanish, Catalan, and common English given names (folded lowercase).
// Intentionally excludes generic nouns/test-fixture words like "vela", "sol", "mar", "bruma", "nil" unless paired.
const GIVEN_NAMES = new Set(
  (
    "maria|carmen|jose|antonio|juan|manuel|francisco|david|javier|daniel|carlos|jesus|" +
    "alejandro|miguel|rafael|pedro|angel|pablo|sergio|fernando|jorge|luis|alberto|" +
    "alvaro|adrian|diego|raul|ivan|ruben|enrique|ramon|vicente|andres|joaquin|" +
    "santiago|victor|eduardo|roberto|jaime|mario|marcos|hugo|mateo|lucas|martin|" +
    "leo|izan|guillermo|gabriel|hector|oscar|ignacio|marc|jordi|oriol|pol|arnau|" +
    "pau|joan|xavier|sergi|roger|aleix|albert|guillem|francesc|josep|ricard|carles|" +
    "iker|unai|asier|mikel|jon|gorka|ander|xabier|ana|laura|cristina|marta|paula|" +
    "sara|lucia|elena|alicia|patricia|raquel|andrea|alba|claudia|sofia|irene|" +
    "natalia|beatriz|nuria|silvia|rocio|monica|susana|pilar|dolores|isabel|rosa|" +
    "teresa|mercedes|antonia|juani|francisca|josefa|concepcion|angeles|encarnacion|" +
    "julia|valeria|daniela|martina|emma|noa|vega|ines|miriam|eva|sonia|veronica|" +
    "yolanda|esther|lorena|sandro|sandra|amparo|gemmas|gemma|montserrat|laia|mireia|" +
    "ainhoa|nerea|uxia|ane|maite|leire|itziar|clara|carla|olivia|ariadna|ona|blanca|" +
    "celia|lidia|marina|rebeca|angela|noelia|paloma|rosario|consuelo|inmaculada|" +
    "mercedes|victoria|ester|judit|anna|meritxell|berta|elisabet|mariona|ainara|" +
    "john|james|robert|michael|william|richard|thomas|charles|christopher|matthew|" +
    "anthony|mark|donald|steven|paul|andrew|joshua|kenneth|kevin|brian|george|" +
    "edward|ronald|timothy|jason|jeffrey|ryan|jacob|gary|nicholas|eric|stephen|" +
    "jonathan|larry|justin|scott|brandon|benjamin|samuel|frank|gregory|raymond|" +
    "patrick|alexander|jack|dennis|jerry|tyler|aaron|henry|douglas|peter|adam|" +
    "nathan|zachary|walter|kyle|harold|carl|arthur|gerald|keith|lawrence|jesse|" +
    "mary|jennifer|linda|elizabeth|barbara|susan|jessica|sarah|karen|lisa|nancy|" +
    "betty|margaret|ashley|kimberly|emily|donna|michelle|carol|amanda|dorothy|" +
    "melissa|deborah|stephanie|rebecca|sharon|kathleen|amy|shirley|brenda|pamela|" +
    "nicole|helen|samantha|katherine|christine|debra|rachel|carolyn|janet|catherine|" +
    "heather|diane|ruth|olivia|joyce|virginia|lauren|kelly|christina|joan|evelyn|" +
    "juan carlos|jose antonio|jose luis|jose manuel|jose maria|maria carmen|" +
    "maria jose|maria dolores|maria teresa|maria pilar|ana maria|luis miguel|" +
    "miguel angel|francisco javier|juan jose|juan manuel|juan antonio|pedro luis|" +
    "francisco jose|rosa maria|carmen maria"
  ).split("|"),
);

// Top ~350 Spanish/Catalan/English surnames (folded lowercase).
const SURNAMES = new Set(
  (
    "garcia|rodriguez|gonzalez|fernandez|lopez|martinez|sanchez|perez|gomez|martin|" +
    "jimenez|hernandez|ruiz|diaz|moreno|munoz|alvarez|romero|alonso|gutierrez|" +
    "navarro|torres|dominguez|vazquez|ramos|gil|ramirez|serrano|blanco|molina|" +
    "morales|suarez|ortega|delgado|castro|ortiz|rubio|marin|sanz|nunez|iglesias|" +
    "medina|garrido|cortes|castillo|santos|lozano|guerrero|cano|prieto|mendez|" +
    "cruz|calvo|gallego|vidal|leon|marquez|herrera|pena|flores|cabrera|campos|" +
    "vega|fuentes|carrasco|diez|caballero|reyes|nieto|aguilar|pascual|santana|" +
    "herrero|lorenzo|montero|hidalgo|gimenez|ibanez|ferrer|duran|santiago|" +
    "benitez|mora|vicente|vargas|arias|carmona|crespo|roman|pastor|soto|saez|" +
    "velasco|moya|soler|parra|esteban|bravo|gallardo|rojas|pardo|merino|franco|" +
    "espinosa|lara|izquierdo|rivas|silva|rivera|casado|arroyo|redondo|camacho|" +
    "rey|vera|otero|luque|galan|montes|rios|sierra|segura|carrillo|marcos|marti|" +
    "soriano|mendoza|bernal|robles|vila|palacios|valero|exposito|benito|varela|" +
    "andres|macias|pereira|guerra|heredia|bueno|roldan|mateo|villar|contreras|" +
    "miranda|guillen|mateos|escudero|aguilera|menendez|casas|aparicio|salazar|" +
    "calero|abellan|acosta|adrian|agudo|aguirre|alba|alcala|alcaraz|alcolea|" +
    "alegre|aleix|almansa|almendros|alvarado|amador|amaya|amoros|andrade|anguita|" +
    "antunez|aparisi|aragon|aranda|aranega|araujo|arce|arevalo|armas|arnau|" +
    "arribas|artigas|asensio|avila|ayala|aznar|badia|baena|baeza|balaguer|" +
    "ballester|ballesteros|baquero|barba|barbero|barcelo|barragan|barrera|barrio|" +
    "barrios|barroso|bartolome|bas|batlle|bautista|becerra|belmonte|beltran|" +
    "benavent|beneito|berenguer|bermejo|bermudez|bernad|bernat|berrocal|blasco|" +
    "blazquez|boada|boix|bonet|bonilla|borja|borras|bosch|botella|boveda|boza|" +
    "brugada|brull|buendia|burgos|bustamante|bustos|caballero|cabanes|cabeza|" +
    "cabezas|cabezuelo|cabre|cadenas|cal|calatayud|calderon|calle|calleja|" +
    "calvo|camara|campillo|camprubi|canal|canals|canas|candela|cantero|canto|" +
    "canton|caparros|capdevila|capilla|caraballo|carbajo|carballo|carbonell|" +
    "cardenas|cardona|carmona|carnero|caro|carpio|carranza|carrascosa|carreira|" +
    "carretero|carrio|carrion|casanova|casanovas|casares|casas|castaneda|" +
    "castell|castellano|castellanos|castello|castells|castilla|cazorla|ceballos|" +
    "celma|clemente|cobo|cobos|codina|coll|collado|colom|colomer|coma|comas|" +
    "company|conesa|corral|correa|costa|cots|crespi|cuadrado|cuenca|cuesta|" +
    "cueto|cuevas|dalmau|delgado|domenech|duarte|duque|elias|encinas|enriquez|" +
    "escalona|escobar|escolano|escribano|escriva|espejo|espina|espinos|espinosa|" +
    "esteve|estrada|fabra|fabregat|fajar|fajardo|falco|falcon|farre|feijoo|" +
    "felipe|feliu|ferrando|ferre|ferreiro|ferrera|ferro|figueras|figueroa|" +
    "fonseca|font|fontanet|forner|fort|fortes|fraga|fraile|franch|frutos|fuster|" +
    "gabaldon|gaitan|galvez|gamarra|gamero|garces|garro|gascon|gavilan|gaya|" +
    "gelabert|genis|gili|gimeno|giner|giron|gisbert|godoy|goicoechea|gomis|" +
    "gordillo|gracia|granados|grau|guajardo|guardia|guell|guzman|heras|hermida|" +
    "hermoso|hernando|herranz|herreros|hervas|hierro|hinojosa|homs|huertas|" +
    "huguet|hurtado|iglesia|illana|infante|iniesta|iñiguez|iniguez|iribarren|" +
    "jaen|jaime|jara|jaramillo|jorda|jordan|jover|juan|juarez|julia|jurado|" +
    "juste|laguna|lama|lamas|landa|larrea|laso|lázaro|lazaro|leal|ledesma|" +
    "leiva|lerma|linan|llamas|llanos|llaurado|lledo|llobera|llopis|llorens|" +
    "llorente|lluch|lobato|lobo|lomas|lombardo|lopez|losada|lucas|lucena|lujan|" +
    "luna|luque|machado|macia|madera|madrid|madrigal|maestre|magana|maldonado|" +
    "mancebo|manrique|manzano|marcelo|march|marco|marcos|mari|mariscal|marmol|" +
    "marques|martorell|mas|mascaró|mascaro|mata|matas|mateu|mayoral|maza|" +
    "medrano|mejias|melero|melgar|mena|mencia|mendieta|merchan|mesa|meseguer|" +
    "mestre|miguel|millan|minguez|mir|miralles|miro|mohedano|molero|moliner|" +
    "molino|moll|moncada|monge|monleon|monserrat|montalvo|montaner|montesinos|" +
    "montoya|moraga|moral|moraleda|morcillo|morell|moreno|morera|morillo|moro|" +
    "mosquera|mota|moya|muniz|muntaner|mur|murcia|murillo|muro|nadal|najera|" +
    "narvaez|navas|nebreda|negrete|neira|nicolas|niubo|noguera|nogueras|nogues|" +
    "noriega|nova|novo|novoa|obregon|oca|ocana|ochoa|ojeda|oliva|olivares|" +
    "oliver|olivera|oliveras|olmedo|olmo|olmos|olvera|ordonez|orellana|oriol|" +
    "oro|orozco|ortega|ortigosa|osorio|osuna|oviedo|pablos|pacheco|padilla|" +
    "paez|pages|palacio|palau|palomino|palomo|paniagua|pardo|paredes|pareja|" +
    "parejo|parrilla|pascual|patino|pato|paul|pavon|paz|pazos|pedraza|pedrero|" +
    "pedro|pedrosa|peinado|pelayo|pelaez|pellicer|penalva|penas|peral|perales|" +
    "peralta|perdomo|perea|pereiro|perello|peris|pernas|pico|picon|pina|pineda|" +
    "pinedo|pinilla|pino|pinos|pintado|pinto|piquer|piqueras|pizarro|pla|plana|" +
    "planas|plaza|pol|polo|pomares|ponce|pons|porras|porta|portillo|porto|posada|" +
    "pous|poza|pozo|pozos|prada|pradas|prado|prados|prat|prats|pretel|priego|" +
    "puente|puerta|puertas|puga|puig|puigdomenech|pujadas|pujol|pulido|quevedo|" +
    "quiles|quintana|quintanilla|quintero|quiros|rabanillo|rada|ramirez|ramo|" +
    "ramon|ramos|rangel|raya|real|rebollo|recio|redondo|reguera|reina|requena|" +
    "revilla|revuelta|rey|ribera|ribes|ricart|rico|riera|rincon|ripol|ripoll|" +
    "riquelme|risco|roca|rocafort|rodenas|rodilla|rodrigo|roig|roldan|roma|" +
    "romera|romero|ros|rosa|rosales|rosell|rosello|roura|rovira|royo|ruano|" +
    "rubia|rubio|rueda|ruiz|saavedra|sabater|sacristan|saenz|saez|sagrera|" +
    "sala|salamanca|salas|salazar|salcedo|saldana|sales|salgado|salinas|salmeron|" +
    "salmon|salom|salvador|salvatierra|samper|san|sancho|sandoval|sanjuan|" +
    "sanmartin|sans|santamaria|santana|santiago|santolaria|sanz|sastre|saura|" +
    "sebastian|segarra|segui|segundo|segura|seller|selva|sempere|sendra|senent|" +
    "seoane|sepulveda|serra|serrano|sesma|sevilla|sevillano|sierra|siles|silva|" +
    "simo|simon|sobrino|sola|solana|solano|soler|solis|soria|soriano|sosa|soto|" +
    "suarez|subirana|sureda|taboada|talavera|tamayo|tapia|tarazona|tarrago|" +
    "tejada|tejeda|tejero|tellez|tello|tena|terol|terrero|teruel|tobar|toledo|" +
    "tomas|tome|toribio|tormo|tornero|toro|torralba|torre|torregrosa|torrents|" +
    "torres|tortosa|tovar|trigo|trinidad|trujillo|tudela|tur|ubeda|ugarte|" +
    "urbano|urena|uria|uriarte|uribe|urraca|urrutia|usategui|val|valcarcel|" +
    "valdes|valdivia|valencia|valentin|valenzuela|valera|valero|vall|valle|" +
    "vallejo|valles|vallespí|valls|valverde|vaquero|vara|varas|vargas|vasco|" +
    "vazquez|vega|vegas|vela|velasco|velazquez|velez|vendrell|ventura|vera|" +
    "verdaguer|verdejo|verdu|vergara|viana|vicens|vicente|viciana|vidal|viedma|" +
    "viejo|vigo|vila|vilalta|vilaplana|vilar|vilas|villa|villalba|villalobos|" +
    "villalon|villanueva|villar|villareal|villarreal|villaverde|villegas|" +
    "villena|vinas|vives|vizcaino|yague|yanes|yanez|yuste|zafra|zambrano|" +
    "zamora|zapata|zapatero|zaragoza|zarate|zarco|zorrilla|zurita|smith|johnson|" +
    "williams|brown|jones|miller|davis|wilson|moore|taylor|anderson|thomas|" +
    "jackson|white|harris|thompson|robinson|clark|lewis|walker|hall|allen|young|" +
    "king|wright|scott|green|baker|adams|nelson|hill|campbell|mitchell|roberts|" +
    "carter|phillips|evans|turner|parker|collins|edwards|stewart|morris|murphy|" +
    "cook|rogers|morgan|peterson|cooper|reed|bailey|bell|howard|ward|richardson"
  ).split("|"),
);

const CITIES = new Set(
  (
    "madrid|barcelona|valencia|sevilla|zaragoza|malaga|murcia|palma|bilbao|" +
    "alicante|cordoba|valladolid|vigo|gijon|hospitalet|vitoria|coruna|elche|" +
    "granada|terrassa|badalona|oviedo|sabadell|cartagena|jerez|mostoles|" +
    "pamplona|almeria|alcala|fuenlabrada|leganes|san sebastian|getafe|burgos|" +
    "albacete|castellon|santander|alcorcon|logrono|badajoz|salamanca|huelva|" +
    "marbella|lleida|tarragona|leon|cadiz|jaen|ourense|girona|lugo|toledo|" +
    "guadalajara|caceres|palencia|zamora|avila|segovia|cuenca|huesca|teruel|" +
    "soria|alcobendas|pozuelo|majadahonda|las rozas|reus|mataro|granollers|" +
    "manresa|vic|igualada|torrevieja|benidorm|oriuela|gandia|paterna|sagunto"
  ).split("|"),
);

const ORG_PREFIXES =
  "Banco|Caja|Grupo|Cl[ií]nica|Consultora|Talleres|Industrias|Editorial|Transportes|Inmobiliaria|Despacho|Bufete|Ayuntamiento|Diputaci[oó]n|Generalitat|Ministerio|Universidad|Fundaci[oó]n|Asociaci[oó]n|Instituto|Hospital|Cl[ií]nic|Mutua|Seguros|Constructora|Log[ií]stica|Laboratorios";

const CAP_WORD = String.raw`\p{Lu}[\p{L}\p{M}'’-]{1,24}`;
const PARTICLE = String.raw`(?:de|del|la|las|los|y|i)`;
const PERSON_SPAN = new RegExp(
  `(?<![\\p{L}\\p{M}\\d_])(${CAP_WORD})(?:[ \\t]+(${CAP_WORD}))?(?:[ \\t]+(${PARTICLE}))?[ \\t]+(${CAP_WORD})(?:[ \\t]+(${CAP_WORD}))?(?![\\p{L}\\p{M}\\d_])`,
  "gu",
);
const ORG_PREFIX_RE = new RegExp(
  `(?<![\\p{L}\\p{M}\\d_])(?:${ORG_PREFIXES})(?:[ \\t]+(?:de|del|la|las|los|d'|l'))?(?:[ \\t]+${CAP_WORD}){1,4}(?![\\p{L}\\p{M}\\d_])`,
  "gu",
);
const CITY_CUE_RE = new RegExp(
  `\\b(?:en|a|desde|hacia|de|in|from|to)[ \\t]+(${CAP_WORD}(?:[ \\t]+${CAP_WORD}){0,2})`,
  "gu",
);

const NON_NAME_LEAD = new Set([
  "calle",
  "avenida",
  "plaza",
  "paseo",
  "ronda",
  "camino",
  "carrer",
  "entre",
  "para",
  "sobre",
  "desde",
  "hasta",
  "segun",
  "mediante",
  "durante",
  "contrato",
  "informe",
  "factura",
  "anexo",
  "articulo",
  "seccion",
  "proyecto",
  "cliente",
  "empresa",
  "banco",
  "grupo",
  "clinica",
  "consultora",
  "hospital",
  "universidad",
  "ayuntamiento",
  "ministerio",
]);

function overlaps(signals: readonly Signal[], s: number, e: number): boolean {
  return signals.some((x) => x.start < e && x.end > s);
}

/**
 * Nivel 1 NER local (< 2 ms, 100% offline):
 * Detecta nombres completos españoles/catalanes/ingleses (nomenclátor INE),
 * entidades con prefijo institucional/empresarial y ciudades tras preposición.
 */
export function detectSpanishNer(
  text: string,
  existingSignals: readonly Signal[],
): Signal[] {
  const out: Signal[] = [];
  const seen = [...existingSignals];

  // 1. Organization prefixes first (e.g., "Banco Sabadell", "Consultora Ibérica")
  for (const m of text.matchAll(ORG_PREFIX_RE)) {
    const start = m.index!;
    const end = start + m[0].length;
    if (overlaps(seen, start, end)) continue;
    const sig: Signal = {
      start,
      end,
      category: "ORGANIZACION",
      rule: "ner-local-org-v1",
      evidence: "Entidad u organización probable (NER rápido local)",
    };
    out.push(sig);
    seen.push(sig);
  }

  // 2. Multi-word person names backed by INE given names & surnames
  for (const m of text.matchAll(PERSON_SPAN)) {
    const start = m.index!;
    const end = start + m[0].length;
    if (overlaps(seen, start, end)) continue;
    const rawWords = m[0].trim().split(/[ \t]+/);
    const contentWords = rawWords.filter(
      (w) => !/^(?:de|del|la|las|los|y|i)$/i.test(w),
    );
    if (contentWords.length < 2 || contentWords.length > 4) continue;

    const first = foldSimple(contentWords[0]!);
    if (NON_NAME_LEAD.has(first)) continue;

    const w1 = foldSimple(contentWords[0]!);
    const w2 = foldSimple(contentWords[1]!);
    const wLast = foldSimple(contentWords.at(-1)!);
    const compoundFirst =
      contentWords.length >= 3 ? `${w1} ${w2}` : "";

    const hasGiven =
      GIVEN_NAMES.has(w1) || (compoundFirst !== "" && GIVEN_NAMES.has(compoundFirst));
    const hasSurname =
      SURNAMES.has(w2) ||
      SURNAMES.has(wLast) ||
      (contentWords.length >= 3 && SURNAMES.has(foldSimple(contentWords[2]!)));

    // Require strong evidence: either (given name + known surname) or (compound INE given name + capitalized surname)
    if (
      (hasGiven && hasSurname) ||
      (compoundFirst !== "" && GIVEN_NAMES.has(compoundFirst))
    ) {
      const sig: Signal = {
        start,
        end,
        category: "PERSONA",
        rule: "ner-local-persona-v1",
        evidence: "Nombre completo probable (NER rápido local)",
      };
      out.push(sig);
      seen.push(sig);
    }
  }

  // 3. Major cities preceded by spatial prepositions
  for (const m of text.matchAll(CITY_CUE_RE)) {
    const city = m[1]!;
    const start = m.index! + m[0].length - city.length;
    const end = start + city.length;
    if (overlaps(seen, start, end)) continue;
    if (CITIES.has(foldSimple(city))) {
      const sig: Signal = {
        start,
        end,
        category: "LUGAR",
        rule: "ner-local-lugar-v1",
        evidence: "Localidad probable (NER rápido local)",
      };
      out.push(sig);
      seen.push(sig);
    }
  }

  return out;
}
