import { describe, expect, it, vi } from "vitest";

import { createHttpLobbyDirectory } from "../src/adapters/httpLobbyDirectory.ts";

describe("HttpLobbyDirectoryAdapter", () => {
  it("fetches, maps public LobbyContext, caches, and invalidates cleanly", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        lobbyId: "banana",
        status: "IN_GAME",
        createdAt: 123,
        players: [
          { id: 0, name: "Alex", difficulty: null, isOnline: true, strikes: 0 },
          {
            id: 1,
            name: "Bot-1",
            difficulty: "Hard",
            isOnline: false,
            strikes: 0,
            botTone: "Friendly",
            isAfkReplacement: false,
          },
          {
            id: 2,
            name: "Bob",
            difficulty: "Hard",
            isOnline: false,
            strikes: 2,
            botTone: "Toxic",
            isAfkReplacement: true,
          },
        ],
      }),
    })) as unknown as typeof fetch;

    const directory = createHttpLobbyDirectory({
      engineBaseUrl: "http://wizard-engine:5001/",
      fetchImpl: fetchMock,
    });

    const first = await directory.getLobby("banana");
    expect(first).toEqual({
      lobbyId: "banana",
      players: [
        { id: 0, name: "Alex", difficulty: null, isOnline: true, strikes: 0 },
        {
          id: 1,
          name: "Bot-1",
          difficulty: "Hard",
          isOnline: false,
          strikes: 0,
          botTone: "Friendly",
          isAfkReplacement: false,
        },
        {
          id: 2,
          name: "Bob",
          difficulty: "Hard",
          isOnline: false,
          strikes: 2,
          botTone: "Toxic",
          isAfkReplacement: true,
        },
      ],
    });
    // Cached read does not re-fetch
    await directory.getLobby("banana");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Invalidate forces next fetch
    directory.invalidate("banana");
    await directory.getLobby("banana");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns null gracefully on HTTP error or network failure", async () => {
    const notFound = createHttpLobbyDirectory({
      engineBaseUrl: "http://wizard-engine:5001",
      fetchImpl: (async () => ({
        ok: false,
        status: 404,
      })) as unknown as typeof fetch,
    });
    expect(await notFound.getLobby("missing")).toBeNull();

    const networkErr = createHttpLobbyDirectory({
      engineBaseUrl: "http://wizard-engine:5001",
      fetchImpl: (async () => {
        throw new Error("ECONNREFUSED");
      }) as unknown as typeof fetch,
    });
    expect(await networkErr.getLobby("banana")).toBeNull();
  });
});
