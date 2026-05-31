import argparse
import asyncio
from dataclasses import dataclass
from typing import Any

from bleak import BleakClient, BleakScanner


UUID_HUE_IDENTIFIER = "0000fe0f-0000-1000-8000-00805f9b34fb"
UUID_POWER = "932c32bd-0002-47a2-835a-a8d455b859dd"
UUID_BRIGHTNESS = "932c32bd-0003-47a2-835a-a8d455b859dd"
UUID_TEMPERATURE = "932c32bd-0004-47a2-835a-a8d455b859dd"
UUID_XY_COLOUR = "932c32bd-0005-47a2-835a-a8d455b859dd"
UUID_EFFECTS = "932c32bd-0007-47a2-835a-a8d455b859dd"

EFFECT_ON = bytes.fromhex("010101")
EFFECT_BRIGHTNESS_70 = bytes.fromhex("0201b2")


@dataclass
class Candidate:
    device: Any
    advertisement: Any | None


def bytes_hex(value: bytes | bytearray | None) -> str:
    if value is None:
        return "<none>"
    return bytes(value).hex(" ")


def is_hue_candidate(device: Any, advertisement: Any | None, query: str | None) -> bool:
    name = (device.name or "").lower()
    address = (device.address or "").lower()
    service_uuids = [uuid.lower() for uuid in (getattr(advertisement, "service_uuids", None) or [])]
    query_match = bool(query and (query.lower() in name or query.lower() in address))
    return query_match or "hue" in name or "bed" in name or UUID_HUE_IDENTIFIER in service_uuids


async def discover(query: str | None, timeout: float) -> list[Candidate]:
    print(f"Scanning for {timeout:.0f}s...")
    found = await BleakScanner.discover(timeout=timeout, return_adv=True)
    candidates: list[Candidate] = []

    if isinstance(found, dict):
      iterable = found.values()
    else:
      iterable = [(device, None) for device in found]

    for item in iterable:
        device, advertisement = item
        service_uuids = getattr(advertisement, "service_uuids", None) or []
        rssi = getattr(advertisement, "rssi", None)
        print(f"- {device.name!r} {device.address} rssi={rssi} services={service_uuids}")
        if is_hue_candidate(device, advertisement, query):
            candidates.append(Candidate(device=device, advertisement=advertisement))

    return candidates


async def get_services(client: BleakClient):
    services_attr = getattr(client, "services", None)
    if services_attr is not None:
        return services_attr
    return await client.get_services()


async def try_read(client: BleakClient, uuid: str):
    try:
        value = await client.read_gatt_char(uuid)
        print(f"READ  {uuid} ok value={bytes_hex(value)}")
        return value
    except Exception as error:
        print(f"READ  {uuid} failed: {type(error).__name__}: {error}")
        return None


async def try_write(client: BleakClient, uuid: str, value: bytes, response: bool):
    try:
        await client.write_gatt_char(uuid, value, response=response)
        print(f"WRITE {uuid} response={response} ok value={bytes_hex(value)}")
        return True
    except Exception as error:
        print(f"WRITE {uuid} response={response} failed: {type(error).__name__}: {error}")
        return False


async def probe(candidate: Candidate):
    device = candidate.device
    print(f"\nConnecting to {device.name!r} {device.address}...")
    async with BleakClient(device, timeout=20.0) as client:
        print(f"Connected: {client.is_connected}")
        print(f"Client has pair(): {hasattr(client, 'pair')}")

        services = await get_services(client)
        print("\nServices:")
        for service in services:
            print(f"[Service] {service.uuid} {service.description}")
            for char in service.characteristics:
                print(f"  [Characteristic] {char.uuid} props={char.properties}")

        print("\nInitial reads:")
        await try_read(client, UUID_POWER)
        await try_read(client, UUID_BRIGHTNESS)
        await try_read(client, UUID_TEMPERATURE)
        await try_read(client, UUID_XY_COLOUR)
        await try_read(client, UUID_EFFECTS)

        print("\nWrite probes:")
        for response in (True, False):
            await try_write(client, UUID_POWER, b"\x01", response=response)
            await asyncio.sleep(0.5)
            await try_read(client, UUID_POWER)

        for response in (True, False):
            await try_write(client, UUID_EFFECTS, EFFECT_ON, response=response)
            await asyncio.sleep(0.5)
            await try_read(client, UUID_POWER)

        for response in (True, False):
            await try_write(client, UUID_BRIGHTNESS, bytes([178]), response=response)
            await asyncio.sleep(0.5)
            await try_read(client, UUID_BRIGHTNESS)

        for response in (True, False):
            await try_write(client, UUID_EFFECTS, EFFECT_BRIGHTNESS_70, response=response)
            await asyncio.sleep(0.5)
            await try_read(client, UUID_BRIGHTNESS)


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--query", default="bed", help="Device name/address substring to prefer.")
    parser.add_argument("--timeout", default=10.0, type=float)
    args = parser.parse_args()

    candidates = await discover(args.query, args.timeout)
    if not candidates:
        print("No Hue-like candidates found.")
        return

    print("\nCandidates:")
    for index, candidate in enumerate(candidates):
        print(f"{index}: {candidate.device.name!r} {candidate.device.address}")

    await probe(candidates[0])


if __name__ == "__main__":
    asyncio.run(main())
