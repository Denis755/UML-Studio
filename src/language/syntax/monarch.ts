// Monarch syntax highlighting for the uml-dsl language.
export default {
    keywords: [
        'activityDiagram','sequenceDiagram','useCaseDiagram','classDiagram','participant','implements','interface','abstract','database','decision','extends','package','usecase','action','object','static','system','actor','class','merge','start','else','enum','fork','join','loop','alt','end','o--','opt','par'
    ],
    operators: [
        '-->>','--|>','..|>','-->','->>','..>','*--','--','->','..','<<','>>','-',',',':','*','#','+','<','>','~'
    ],
    ignoreCase: false,
    symbols: /-->>|--\|>|\.\.\|>|-->|->>|\.\.>|\*--|--|->|\.\.|<<|>>|-|,|:|\(|\)|\[|\]|\{|\}|\*|#|\+|<|>|~/,

    tokenizer: {
        initial: [
            { regex: /[_a-zA-Z\u0400-\u04FF][\w\u0400-\u04FF]*/, action: { cases: { '@keywords': {"token":"keyword"}, '@default': {"token":"ID"} }} },
            { regex: /[0-9]+/, action: {"token":"number"} },
            { regex: /"(\\.|[^"\\])*"|'(\\.|[^'\\])*'/, action: {"token":"string"} },
            { include: '@whitespace' },
            { regex: /@symbols/, action: { cases: { '@operators': {"token":"operator"}, '@default': {"token":""} }} },
        ],
        whitespace: [
            { regex: /\s+/, action: {"token":"white"} },
            { regex: /\/\*/, action: {"token":"comment","next":"@comment"} },
            { regex: /\/\/[^\n\r]*/, action: {"token":"comment"} },
        ],
        comment: [
            { regex: /[^/\*]+/, action: {"token":"comment"} },
            { regex: /\*\//, action: {"token":"comment","next":"@pop"} },
            { regex: /[/\*]/, action: {"token":"comment"} },
        ],
    }
};
