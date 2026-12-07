/*
 * Граматика предметно-орієнтованої мови (DSL) UML Studio.
 *
 * Один текстовий опис = одна діаграма. Перший рядок задає тип діаграми,
 * далі йдуть оголошення елементів і зв'язків між ними. Набір допустимих
 * елементів і стрілок для кожного типу діаграми перевіряє семантичний
 * валідатор (src/language/uml-validator.ts), граматика ж описує лише
 * синтаксис, спільний для всіх чотирьох типів.
 */
grammar Uml

entry Diagram:
    kind=DiagramKind (title=STRING)?
    (elements+=Element)*;

DiagramKind returns string:
    'classDiagram' | 'useCaseDiagram' | 'sequenceDiagram' | 'activityDiagram';

Element:
    Classifier | Package | Actor | UseCase | SystemBoundary | Participant
    | ActivityNode | Fragment | Relationship;

// ---------- Діаграма класів ----------

Classifier:
    (abstract?='abstract')? kind=ClassifierKind name=ID (label=STRING)?
    (stereotype=Stereotype)?
    ('extends' superTypes+=ID (',' superTypes+=ID)*)?
    ('implements' interfaces+=ID (',' interfaces+=ID)*)?
    ('{' (members+=Member)* '}')?;

ClassifierKind returns string:
    'class' | 'interface' | 'enum';

Stereotype:
    '<<' name=Name '>>';

Member:
    (visibility=Visibility)? (static?='static')? (abstract?='abstract')?
    name=Name
    (operation?='(' (params+=Parameter (',' params+=Parameter)*)? ')')?
    (':' type=TypeRef)?
    (multiplicity=Multiplicity)?
    ','?;

Parameter:
    name=Name (':' type=TypeRef)?;

Multiplicity returns string:
    '[' (INT | '*') ('..' (INT | '*'))? ']';

Visibility returns string:
    '+' | '-' | '#' | '~';

TypeRef returns string:
    Name ('<' TypeRef (',' TypeRef)* '>')? ('[' ']')?;

Package:
    'package' name=ID (label=STRING)? '{' (elements+=Element)* '}';

// ---------- Діаграма варіантів використання ----------

Actor:
    'actor' name=ID (label=STRING)?;

UseCase:
    'usecase' name=ID (label=STRING)?;

SystemBoundary:
    'system' label=STRING '{' (elements+=Element)* '}';

// ---------- Діаграма послідовності ----------

Participant:
    kind=ParticipantKind name=ID (label=STRING)?;

ParticipantKind returns string:
    'participant' | 'object' | 'database';

Fragment:
    kind=FragmentKind (condition=STRING)? '{' (elements+=Element)* '}'
    (elseParts+=ElsePart)*;

FragmentKind returns string:
    'alt' | 'opt' | 'loop' | 'par';

ElsePart:
    'else' (condition=STRING)? '{' (elements+=Element)* '}';

// ---------- Діаграма діяльності ----------

ActivityNode:
    kind=ActivityNodeKind name=ID (label=STRING)?;

ActivityNodeKind returns string:
    'start' | 'end' | 'action' | 'decision' | 'merge' | 'fork' | 'join';

// ---------- Зв'язки (спільні для всіх типів діаграм) ----------

Relationship:
    source=ID (sourceMult=STRING)? arrow=Arrow (targetMult=STRING)? target=ID
    (':' (label=STRING | call=Call))?;

Arrow returns string:
    '--|>' | '..|>' | '-->>' | '-->' | '..>' | '->>' | '->'
    | '*--' | 'o--' | '--' | '..';

Call returns string:
    Name ('(' (Argument (',' Argument)*)? ')')?;

Argument returns string:
    Name | INT | STRING;

// Ключові слова, які дозволено використовувати як імена членів класу,
// параметрів і типів (там вони не створюють неоднозначності).
Name returns string:
    ID | 'start' | 'end' | 'action' | 'decision' | 'merge' | 'fork' | 'join'
    | 'object' | 'database' | 'participant' | 'package' | 'system'
    | 'alt' | 'opt' | 'loop' | 'par' | 'else' | 'actor' | 'usecase'
    | 'class' | 'interface' | 'enum';

hidden terminal WS: /\s+/;
terminal ID: /[_a-zA-Z\u0400-\u04FF][\w\u0400-\u04FF]*/;
terminal INT returns number: /[0-9]+/;
terminal STRING: /"(\\.|[^"\\])*"|'(\\.|[^'\\])*'/;

hidden terminal ML_COMMENT: /\/\*[\s\S]*?\*\//;
hidden terminal SL_COMMENT: /\/\/[^\n\r]*/;
