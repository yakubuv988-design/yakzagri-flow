import {
  appUrlForPath,
  buildIpfsGatewayUrl,
  IPFS_GATEWAYS,
  resolveStellarNetwork,
  sanitizeExternalUrl,
  screenForPath,
  stellarExplorerTxUrl,
  webUrlForTrade,
} from "@/lib/links";

describe("web <-> app link mapping", () => {
  it("maps a trade detail path to the app scheme URL", () => {
    expect(appUrlForPath("/trades/T-123")).toBe("amanavault://trades/T-123");
    expect(screenForPath("/trades/T-123")).toBe("TradeDetail");
  });

  it("maps dispute + evidence + list paths", () => {
    expect(appUrlForPath("/disputes/D9")).toBe("amanavault://disputes/D9");
    expect(appUrlForPath("/trades/T1/evidence")).toBe("amanavault://evidence/T1");
    expect(appUrlForPath("/trades")).toBe("amanavault://trades");
  });

  it("returns null for non-deep-linkable paths", () => {
    expect(appUrlForPath("/dashboard")).toBeNull();
    expect(screenForPath("/settings")).toBeNull();
  });

  it("builds a shareable web URL for a trade", () => {
    expect(webUrlForTrade("T-123")).toBe("https://amanavault.app/trades/T-123");
  });
});

describe("stellarExplorerTxUrl", () => {
  const HASH = "3389e9f0f1a65f19736cacf544c2e825313e8447f569233bb8db39aa607c8889";

  it("builds a Stellar explorer URL for a transaction hash", () => {
    expect(stellarExplorerTxUrl(HASH)).toBe(
      `https://stellar.expert/explorer/testnet/tx/${HASH}`,
    );
  });

  it("supports a configurable network", () => {
    expect(stellarExplorerTxUrl(HASH, "public")).toBe(
      `https://stellar.expert/explorer/public/tx/${HASH}`,
    );
  });

  it("trims surrounding whitespace from the hash", () => {
    expect(stellarExplorerTxUrl(`  ${HASH}  `)).toBe(
      `https://stellar.expert/explorer/testnet/tx/${HASH}`,
    );
  });

  it("returns null for an empty hash", () => {
    expect(stellarExplorerTxUrl("")).toBeNull();
    expect(stellarExplorerTxUrl("   ")).toBeNull();
  });
});

describe("IPFS gateway helpers", () => {
  const CID = "QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG";

  afterEach(() => {
    delete process.env.NEXT_PUBLIC_PINATA_GATEWAY;
  });

  it("orders gateways with pinata.cloud then ipfs.io by default", () => {
    delete process.env.NEXT_PUBLIC_PINATA_GATEWAY;
    expect(IPFS_GATEWAYS).toEqual([
      "https://gateway.pinata.cloud",
      "https://ipfs.io",
    ]);
  });

  it("puts NEXT_PUBLIC_PINATA_GATEWAY first when configured", () => {
    process.env.NEXT_PUBLIC_PINATA_GATEWAY = "https://my.gateway.example";
    expect(IPFS_GATEWAYS[0]).toBe("https://my.gateway.example");
    expect(IPFS_GATEWAYS).toContain("https://gateway.pinata.cloud");
    expect(IPFS_GATEWAYS).toContain("https://ipfs.io");
  });

  it("builds failover URLs by gateway index", () => {
    delete process.env.NEXT_PUBLIC_PINATA_GATEWAY;
    expect(buildIpfsGatewayUrl(CID, 0)).toBe(
      `https://gateway.pinata.cloud/ipfs/${CID}`,
    );
    expect(buildIpfsGatewayUrl(CID, 1)).toBe(`https://ipfs.io/ipfs/${CID}`);
  });

  it("rejects invalid and path-traversal CIDs", () => {
    expect(() => buildIpfsGatewayUrl("")).toThrow();
    expect(() => buildIpfsGatewayUrl("../etc/passwd")).toThrow();
    expect(() => buildIpfsGatewayUrl("Qm/../evil")).toThrow();
    expect(() => buildIpfsGatewayUrl("not a cid")).toThrow();
  });
});

describe("sanitizeExternalUrl", () => {
  const ORIGINAL_ENV = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = ORIGINAL_ENV;
  });

  it("allows http://localhost URLs in development", () => {
    process.env.NODE_ENV = "development";
    expect(sanitizeExternalUrl("http://localhost:4000/health")).toBe(
      "http://localhost:4000/health",
    );
  });

  it("rejects http://localhost URLs in production", () => {
    process.env.NODE_ENV = "production";
    expect(sanitizeExternalUrl("http://localhost:4000/health")).toBeNull();
  });
});

describe("trades/create route matcher", () => {
  it("maps /trades/create to the CreateTrade screen", () => {
    expect(screenForPath("/trades/create")).toBe("CreateTrade");
  });
});

describe("resolveStellarNetwork", () => {
  it("resolves testnet Horizon, explorer and passphrase", () => {
    const net = resolveStellarNetwork("testnet");
    expect(net.network).toBe("testnet");
    expect(net.horizonUrl).toBe("https://horizon-testnet.stellar.org");
    expect(net.explorerNetwork).toBe("testnet");
    expect(net.networkPassphrase).toBe("Test SDF Network ; September 2015");
  });

  it("resolves mainnet Horizon, explorer and passphrase", () => {
    const net = resolveStellarNetwork("mainnet");
    expect(net.network).toBe("mainnet");
    expect(net.horizonUrl).toBe("https://horizon.stellar.org");
    expect(net.explorerNetwork).toBe("public");
    expect(net.networkPassphrase).toBe(
      "Public Global Stellar Network ; September 2015",
    );
  });

  it("normalizes legacy 'public' to mainnet", () => {
    const net = resolveStellarNetwork("public");
    expect(net.network).toBe("mainnet");
    expect(net.horizonUrl).toBe("https://horizon.stellar.org");
    expect(net.explorerNetwork).toBe("public");
  });
});