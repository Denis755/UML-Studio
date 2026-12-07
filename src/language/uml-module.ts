/**
 * Збирання мовних сервісів Langium для DSL UML Studio.
 *
 * Використовується «ядро» Langium без LSP-сервера: парсер (Chevrotain),
 * побудова AST, реєстр валідації та робота з документами виконуються
 * безпосередньо в головному потоці застосунку (у браузері чи Electron).
 */
import {
    createDefaultCoreModule,
    createDefaultSharedCoreModule,
    EmptyFileSystem,
    DefaultLexerErrorMessageProvider,
    inject,
    type LangiumCoreServices,
    type LangiumSharedCoreServices,
    type Module,
    type PartialLangiumCoreServices,
} from 'langium';
import type { IParserErrorMessageProvider, IToken, TokenType } from 'chevrotain';
import { UmlGeneratedModule, UmlGeneratedSharedModule } from './generated/module.js';
import { registerUmlValidationChecks, UmlValidator } from './uml-validator.js';

/** Додаткові сервіси мови (поверх стандартних сервісів Langium). */
export type UmlAddedServices = {
    validation: {
        UmlValidator: UmlValidator;
    };
};

export type UmlServices = LangiumCoreServices & UmlAddedServices;

/** Людська назва токена для повідомлень про синтаксичні помилки. */
export function describeToken(type: TokenType): string {
    const name = type.name;
    if (name.endsWith(':KW')) return `«${name.slice(0, -3)}»`;
    switch (name) {
        case 'ID': return 'ідентифікатор';
        case 'STRING': return 'рядок у лапках';
        case 'INT': return 'число';
        case 'EOF': return 'кінець тексту';
        default: return `«${name}»`;
    }
}

function describeActual(token: IToken | undefined): string {
    if (!token || token.tokenType?.name === 'EOF') return 'кінець тексту';
    return `«${token.image}»`;
}

function uniqueFirstTokens(paths: TokenType[][]): string[] {
    const seen = new Set<string>();
    for (const path of paths) {
        if (path.length > 0) seen.add(describeToken(path[0]));
    }
    return [...seen];
}

/** Повідомлення синтаксичного аналізатора українською мовою. */
export class UkrainianParserErrorMessageProvider implements IParserErrorMessageProvider {
    buildMismatchTokenMessage(options: { expected: TokenType; actual: IToken }): string {
        return `Очікувалося ${describeToken(options.expected)}, але знайдено ${describeActual(options.actual)}.`;
    }

    buildNotAllInputParsedMessage(options: { firstRedundant: IToken }): string {
        return `Зайвий фрагмент тексту, починаючи з ${describeActual(options.firstRedundant)}.`;
    }

    buildNoViableAltMessage(options: { expectedPathsPerAlt: TokenType[][][]; actual: IToken[] }): string {
        const expected = uniqueFirstTokens(options.expectedPathsPerAlt.flat());
        return `Неочікуваний ${describeActual(options.actual[0])}. Очікувалося одне з: ${expected.slice(0, 8).join(', ')}${expected.length > 8 ? '…' : ''}.`;
    }

    buildEarlyExitMessage(options: { expectedIterationPaths: TokenType[][]; actual: IToken[] }): string {
        const expected = uniqueFirstTokens(options.expectedIterationPaths);
        return `Очікувалося щонайменше одне з: ${expected.join(', ')}, але знайдено ${describeActual(options.actual[0])}.`;
    }
}

/** Повідомлення лексичного аналізатора українською мовою. */
export class UkrainianLexerErrorMessageProvider extends DefaultLexerErrorMessageProvider {
    override buildUnexpectedCharactersMessage(fullText: string, startOffset: number, length: number): string {
        return `Неприпустимий символ «${fullText.substr(startOffset, length)}».`;
    }
}

/** Модуль власних сервісів мови. */
export const UmlModule: Module<UmlServices, PartialLangiumCoreServices & UmlAddedServices> = {
    parser: {
        ParserErrorMessageProvider: () => new UkrainianParserErrorMessageProvider(),
        LexerErrorMessageProvider: () => new UkrainianLexerErrorMessageProvider(),
    },
    validation: {
        UmlValidator: () => new UmlValidator(),
    },
};

/** Створює спільні сервіси та сервіси мови UML DSL. */
export function createUmlServices(): { shared: LangiumSharedCoreServices; Uml: UmlServices } {
    const shared = inject(createDefaultSharedCoreModule(EmptyFileSystem), UmlGeneratedSharedModule);
    const Uml = inject(createDefaultCoreModule({ shared }), UmlGeneratedModule, UmlModule);
    shared.ServiceRegistry.register(Uml);
    registerUmlValidationChecks(Uml);
    return { shared, Uml };
}
