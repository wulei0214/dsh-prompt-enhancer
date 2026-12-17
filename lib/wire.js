export const PACKAGE_NAME = '@local/dsh-prompt-enhancer';
export const NAMESPACE = 'promptEnhancer';
export const SESSION_ID_TYPE = '@deepseek-ai/dsh-session/types#SessionId';

function objectParser(fields) {
  return {
    parse(value) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new TypeError('Expected an object');
      }
      const keys = Object.keys(value);
      if (keys.some(key => !(key in fields))) throw new TypeError('Unexpected field');
      return Object.fromEntries(Object.entries(fields).map(([key, parser]) => [key, parser.parse(value[key])]));
    },
  };
}

function stringParser(min, max) {
  return {
    parse(value) {
      if (typeof value !== 'string' || value.length < min || value.length > max) {
        throw new TypeError('Invalid string boundary value');
      }
      return value;
    },
  };
}

function booleanParser() {
  return {
    parse(value) {
      if (typeof value !== 'boolean') throw new TypeError('Expected a boolean');
      return value;
    },
  };
}

function integerParser() {
  return {
    parse(value) {
      if (!Number.isInteger(value) || value < 0) throw new TypeError('Expected a non-negative integer');
      return value;
    },
  };
}

export function createCodecs() {
  const strict = (typeSymbol, schema, description) => ({
    mode: 'strict',
    typeSymbol,
    description,
    create: () => schema,
  });
  const text = strict('string', stringParser(1, 20000), 'Current draft text only.');
  const revision = strict('string', stringParser(1, 128), 'Displayed configuration revision.');
  const config = strict('@local/dsh-prompt-enhancer/types#EnhancerConfig', objectParser({
    provider: stringParser(0, 512),
    model: stringParser(0, 1024),
    revision: stringParser(1, 128),
    ready: booleanParser(),
    confirmedFree: booleanParser(),
    maxTokens: integerParser(),
  }), 'Current prompt enhancer route and readiness.');
  const result = strict('@local/dsh-prompt-enhancer/types#EnhancementResult', objectParser({
    text: stringParser(1, Number.MAX_SAFE_INTEGER),
    provider: stringParser(1, 512),
    model: stringParser(1, 1024),
    usageReported: booleanParser(),
  }), 'Editable enhancement result; usageReported indicates whether the model stream included usage.');
  return {
    agentId: strict(SESSION_ID_TYPE, stringParser(1, 512), 'Live Session Agent identity.'),
    text,
    revision,
    config,
    result,
  };
}

export function createContribution(codecs) {
  for (const name of ['agentId', 'text', 'revision', 'config', 'result']) {
    if (codecs?.[name]?.mode !== 'strict' || typeof codecs[name].create !== 'function'
        || typeof codecs[name].typeSymbol !== 'string') {
      throw new TypeError(`Missing strict Typert codec: ${name}`);
    }
  }

  const invocations = [
    {
      id: `${PACKAGE_NAME}#${NAMESPACE}/getConfig`,
      service: NAMESPACE,
      namespace: NAMESPACE,
      method: 'getConfig',
      invocation: { kind: 'direct' },
      parameters: [],
      result: codecs.config,
      description: 'Read the configured prompt enhancement route and readiness.',
    },
    {
      id: `${PACKAGE_NAME}#${NAMESPACE}/enhance`,
      service: NAMESPACE,
      namespace: NAMESPACE,
      method: 'enhance',
      invocation: { kind: 'direct' },
      parameters: [
        {
          name: 'agent', wire: 'agentId', source: 'lookup', lookup: 'agent',
          codec: codecs.agentId,
          description: 'Live Session Agent resolved by the Host lookup and session authorization.',
        },
        { name: 'text', wire: 'text', source: 'json', codec: codecs.text },
        { name: 'revision', wire: 'revision', source: 'json', codec: codecs.revision },
      ],
      cancellation: { parameter: 'signal' },
      result: codecs.result,
      description: 'Enhance the exact current draft once using the explicitly confirmed route.',
    },
  ];

  return {
    package: PACKAGE_NAME,
    face: 'host',
    schemas: [],
    model: { services: [], events: [], objects: [] },
    invocations,
  };
}

export function createClientContribution(codecs) {
  const host = createContribution(codecs);
  return { package: PACKAGE_NAME, descriptors: host.invocations };
}
