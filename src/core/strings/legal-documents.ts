import { LEGAL_CONSENT_VERSION } from '@/core/legal-consent';

/**
 * Textos legales bilingües (T-039). El resto de la interfaz sigue en `es.ts`.
 * Datos del titular sustituidos el 2026-12-27 (decisión del titular):
 * Williams Rafael Villavizar Hernández, Santo Domingo (República Dominicana),
 * contacto wilrd14official@gmail.com (secundario williamsvillavizar@wilrd14.dev).
 * La región de Supabase es `us-east-1`.
 */
export const LEGAL_LOCALES = ['es', 'en'] as const;
export type LegalLocale = (typeof LEGAL_LOCALES)[number];
export type LegalDocumentKind = 'terms' | 'privacy';

export interface LegalSection {
  readonly id: string;
  readonly heading: string;
  readonly paragraphs: readonly string[];
}

export interface LegalDocument {
  readonly title: string;
  readonly summary: string;
  readonly sections: readonly LegalSection[];
}

export interface LegalBundle {
  readonly versionLabel: string;
  readonly terms: LegalDocument;
  readonly privacy: LegalDocument;
}

const termsEs: LegalDocument = {
  title: 'Términos de servicio',
  summary: 'Estas condiciones regulan el uso de Bolsillo. Léelas antes de crear una cuenta.',
  sections: [
    {
      id: 'who',
      heading: 'Quién ofrece Bolsillo',
      paragraphs: [
        'Bolsillo lo ofrece Williams Rafael Villavizar Hernández, persona natural con domicilio en Santo Domingo, República Dominicana. No es una sociedad ni un banco. Puedes escribir a wilrd14official@gmail.com (correo secundario: williamsvillavizar@wilrd14.dev).',
      ],
    },
    {
      id: 'service',
      heading: 'Qué es el servicio',
      paragraphs: [
        'Bolsillo sirve para anotar gastos e ingresos personales. Sin cuenta, los datos se quedan en el móvil. Con una cuenta opcional puedes respaldarlos y escanear facturas. Ese respaldo se aloja en Supabase, en la región us-east-1.',
        'Bolsillo no se conecta a tu banco, no mueve dinero y no da asesoría financiera.',
      ],
    },
    {
      id: 'age',
      heading: 'Edad mínima: 16 años',
      paragraphs: [
        'Debes tener al menos 16 años para usar Bolsillo y para crear una cuenta. La app no está dirigida a menores de 16 años.',
      ],
    },
    {
      id: 'acceptance',
      heading: 'Aceptación',
      paragraphs: [
        `Crear una cuenta es voluntario. La cuenta no se crea hasta que aceptas estos términos y la Política de privacidad. En ese momento guardamos la versión ${LEGAL_CONSENT_VERSION} y la fecha y hora de la aceptación.`,
      ],
    },
    {
      id: 'use',
      heading: 'Uso debido',
      paragraphs: [
        'Usa Bolsillo para tus propias finanzas. No subas facturas de otra persona sin su permiso, ni uses la app para una actividad ilícita.',
      ],
    },
    {
      id: 'deletion',
      heading: 'Eliminar la cuenta',
      paragraphs: [
        'Puedes eliminar la cuenta desde la app. Eso borra la cuenta, el respaldo del servidor y los datos de ese móvil. Esta acción no se puede deshacer.',
      ],
    },
    {
      id: 'changes',
      heading: 'Cambios',
      paragraphs: [
        'Si estos términos cambian, cambia el número de versión. Crear una cuenta acepta la versión que muestra la pantalla en ese momento.',
      ],
    },
    {
      id: 'law',
      heading: 'Ley y contacto',
      paragraphs: [
        'Estos términos se interpretan según las leyes de la República Dominicana. Si una norma obligatoria te da más protección, esa norma prevalece. Contacto: wilrd14official@gmail.com.',
      ],
    },
  ],
};

const privacyEs: LegalDocument = {
  title: 'Política de privacidad',
  summary: 'Aquí se explica qué datos trata Bolsillo, para qué y dónde se guardan.',
  sections: [
    {
      id: 'controller',
      heading: 'Responsable',
      paragraphs: [
        'Quien responde de estos datos es Williams Rafael Villavizar Hernández, persona natural con domicilio en Santo Domingo, República Dominicana. Contacto: wilrd14official@gmail.com (secundario: williamsvillavizar@wilrd14.dev).',
      ],
    },
    {
      id: 'device',
      heading: 'Datos en el móvil',
      paragraphs: [
        'Sin cuenta, los movimientos, categorías, presupuestos, reglas recurrentes y fotos se quedan en este móvil. No se envían a un servidor.',
      ],
    },
    {
      id: 'account',
      heading: 'Cuenta y finanzas',
      paragraphs: [
        'Con cuenta tratamos tu correo y el secreto de acceso, que custodia el proveedor de identidad. También guardamos la versión de los textos legales y la fecha y hora en que los aceptaste.',
        'Si activas el respaldo, se sincronizan los movimientos (importe, fecha, categoría, nota y comercio), los presupuestos, las reglas recurrentes y la moneda que eliges.',
      ],
    },
    {
      id: 'receipts',
      heading: 'Facturas',
      paragraphs: [
        'La foto se guarda en el móvil y, si tienes cuenta, en un espacio privado a tu nombre. El servidor —no la app— envía la imagen a Anthropic y su modelo de visión se usa solo para extraer comercio, fecha, total e impuestos y proponer el movimiento. Tú revisas esos datos antes de guardarlos. La foto y su lectura se usan únicamente para agregar ese movimiento; la IA no se emplea para ningún otro fin.',
      ],
    },
    {
      id: 'hosting',
      heading: 'Dónde se alojan',
      paragraphs: [
        'La copia de respaldo y las fotos en la nube usan Supabase en la región us-east-1. Cada fila y cada foto solo son accesibles para tu usuario.',
      ],
    },
    {
      id: 'logs',
      heading: 'Registros técnicos',
      paragraphs: [
        'Al escanear una factura, el servidor puede guardar el identificador de tu cuenta, un código de resultado y cuánto tardó la lectura. Ese apunte no incluye la foto ni los importes. Sirve para operar y diagnosticar el servicio.',
      ],
    },
    {
      id: 'limits',
      heading: 'Lo que no hacemos',
      paragraphs: [
        'Bolsillo no muestra publicidad de terceros ni incluye herramientas de analítica. No vendemos tus datos ni los usamos para publicidad.',
      ],
    },
    {
      id: 'retention',
      heading: 'Conservación',
      paragraphs: [
        'Lo que está en el móvil permanece hasta que lo borras en Ajustes o al eliminar la cuenta. Lo del servidor, incluidas las fotos respaldadas, se borra cuando eliminas la cuenta. Eliminar la cuenta no se puede deshacer.',
      ],
    },
    {
      id: 'children',
      heading: 'Menores de 16 años',
      paragraphs: [
        'Bolsillo no está dirigido a menores de 16 años. No crees una cuenta si aún no tienes 16 años.',
      ],
    },
    {
      id: 'rights',
      heading: 'Tus derechos',
      paragraphs: [
        'Puedes corregir tus movimientos en la app, borrar los datos del móvil y eliminar la cuenta. Para cualquier otra petición escribe a wilrd14official@gmail.com.',
      ],
    },
    {
      id: 'changes',
      heading: 'Cambios',
      paragraphs: [
        'Si esta política cambia, cambia el número de versión. La versión vigente es la que muestra la app al crear la cuenta.',
      ],
    },
  ],
};

const termsEn: LegalDocument = {
  title: 'Terms of Service',
  summary: 'These terms govern your use of Bolsillo. Read them before you create an account.',
  sections: [
    {
      id: 'who',
      heading: 'Who offers Bolsillo',
      paragraphs: [
        'Bolsillo is offered by Williams Rafael Villavizar Hernández, a natural person domiciled in Santo Domingo, Dominican Republic. The operator is not a company and not a bank. You can write to wilrd14official@gmail.com (secondary: williamsvillavizar@wilrd14.dev).',
      ],
    },
    {
      id: 'service',
      heading: 'What the service is',
      paragraphs: [
        'Bolsillo is for tracking personal expenses and income. Without an account, data stays on the phone. An optional account lets you back it up and scan receipts. That backup is hosted on Supabase in the region us-east-1.',
        'Bolsillo does not connect to your bank, does not move money, and does not give financial advice.',
      ],
    },
    {
      id: 'age',
      heading: 'Minimum age: 16 years',
      paragraphs: [
        'You must be at least 16 years old to use Bolsillo and to create an account. The app is not directed at anyone under 16.',
      ],
    },
    {
      id: 'acceptance',
      heading: 'Acceptance',
      paragraphs: [
        `Creating an account is optional. The account is not created until you accept these terms and the Privacy Policy. We then store version ${LEGAL_CONSENT_VERSION} and the date and time you accepted.`,
      ],
    },
    {
      id: 'use',
      heading: 'Acceptable use',
      paragraphs: [
        'Use Bolsillo for your own finances. Do not upload someone else’s receipts without their permission, and do not use the app for anything unlawful.',
      ],
    },
    {
      id: 'deletion',
      heading: 'Deleting the account',
      paragraphs: [
        'You can delete the account in the app. That removes the account, the server backup, and the data on that phone. This cannot be undone.',
      ],
    },
    {
      id: 'changes',
      heading: 'Changes',
      paragraphs: [
        'If these terms change, the version number changes. Creating an account accepts the version shown on the screen at that moment.',
      ],
    },
    {
      id: 'law',
      heading: 'Law and contact',
      paragraphs: [
        'These terms are read under the laws of the Dominican Republic. If a mandatory rule gives you stronger protection, that rule prevails. Contact: wilrd14official@gmail.com.',
      ],
    },
  ],
};

const privacyEn: LegalDocument = {
  title: 'Privacy Policy',
  summary: 'This policy explains what data Bolsillo handles, why, and where it is stored.',
  sections: [
    {
      id: 'controller',
      heading: 'Controller',
      paragraphs: [
        'The person responsible for this data is Williams Rafael Villavizar Hernández, a natural person domiciled in Santo Domingo, Dominican Republic. Contact: wilrd14official@gmail.com (secondary: williamsvillavizar@wilrd14.dev).',
      ],
    },
    {
      id: 'device',
      heading: 'Data on the phone',
      paragraphs: [
        'Without an account, transactions, categories, budgets, recurring rules, and photos stay on this phone. They are not sent to a server.',
      ],
    },
    {
      id: 'account',
      heading: 'Account and finances',
      paragraphs: [
        'With an account we process your email and the sign-in secret, which the identity provider stores. We also store the legal-text version and the date and time you accepted it.',
        'If you turn on backup, we sync transactions (amount, date, category, note, and merchant), budgets, recurring rules, and the currency you choose.',
      ],
    },
    {
      id: 'receipts',
      heading: 'Receipts',
      paragraphs: [
        'The photo is stored on the phone and, if you have an account, in a private space in your name. The server — not the app — sends the image to Anthropic and its vision model is used only to extract a merchant, date, total, and tax and propose the transaction. You review those fields before saving. The photo and its reading are used only to add that transaction; the AI is not used for any other purpose.',
      ],
    },
    {
      id: 'hosting',
      heading: 'Where data is hosted',
      paragraphs: [
        'The backup copy and cloud photos use Supabase in the region us-east-1. Each row and each photo is accessible only to your user.',
      ],
    },
    {
      id: 'logs',
      heading: 'Technical logs',
      paragraphs: [
        'When you scan a receipt, the server may store your account id, a result code, and how long the reading took. That record does not include the photo or the amounts. It is used to operate and diagnose the service.',
      ],
    },
    {
      id: 'limits',
      heading: 'What we do not do',
      paragraphs: [
        'Bolsillo does not show third-party advertising and does not include analytics tools. We do not sell your data or use it for advertising.',
      ],
    },
    {
      id: 'retention',
      heading: 'Retention',
      paragraphs: [
        'What is on the phone stays until you erase it in Settings or delete the account. What is on the server, including backed-up photos, is deleted when you delete the account. Deleting the account cannot be undone.',
      ],
    },
    {
      id: 'children',
      heading: 'People under 16',
      paragraphs: [
        'Bolsillo is not directed at anyone under 16 years of age. Do not create an account if you are not yet 16.',
      ],
    },
    {
      id: 'rights',
      heading: 'Your rights',
      paragraphs: [
        'You can correct transactions in the app, erase data on the phone, and delete the account. For any other request, write to wilrd14official@gmail.com.',
      ],
    },
    {
      id: 'changes',
      heading: 'Changes',
      paragraphs: [
        'If this policy changes, the version number changes. The current version is the one the app shows when you create an account.',
      ],
    },
  ],
};

const BUNDLES: Record<LegalLocale, LegalBundle> = {
  es: {
    versionLabel: `Versión ${LEGAL_CONSENT_VERSION}`,
    terms: termsEs,
    privacy: privacyEs,
  },
  en: {
    versionLabel: `Version ${LEGAL_CONSENT_VERSION}`,
    terms: termsEn,
    privacy: privacyEn,
  },
};

/** Devuelve Términos y Privacidad en el idioma pedido. */
export function legalBundle(locale: LegalLocale): LegalBundle {
  return BUNDLES[locale];
}
