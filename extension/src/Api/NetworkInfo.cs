using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;

namespace PlayniteWebOS.Api
{
    /// <summary>The PC's network cards, so the TV can wake it with a magic packet (Wake-on-LAN).</summary>
    public static class NetworkInfo
    {
        /// <summary>
        /// Cards that could wake the PC, the one the TV reached first: [{ mac, ip, broadcast, wifi }].
        /// </summary>
        public static List<object> WakeTargets(string localAddress)
        {
            var local = (localAddress ?? "").Replace("::ffff:", "");
            var targets = new List<Tuple<int, object>>();
            try
            {
                foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (nic.OperationalStatus != OperationalStatus.Up) continue;
                    if (nic.NetworkInterfaceType != NetworkInterfaceType.Ethernet &&
                        nic.NetworkInterfaceType != NetworkInterfaceType.Wireless80211 &&
                        nic.NetworkInterfaceType != NetworkInterfaceType.GigabitEthernet) continue;
                    var mac = nic.GetPhysicalAddress().GetAddressBytes();
                    if (mac.Length != 6) continue;

                    foreach (var unicast in nic.GetIPProperties().UnicastAddresses)
                    {
                        if (unicast.Address.AddressFamily != AddressFamily.InterNetwork || unicast.IPv4Mask == null) continue;
                        var ip = unicast.Address.GetAddressBytes();
                        var mask = unicast.IPv4Mask.GetAddressBytes();
                        var broadcast = new byte[4];
                        for (var i = 0; i < 4; i++) broadcast[i] = (byte)(ip[i] | ~mask[i]);
                        var address = unicast.Address.ToString();
                        targets.Add(Tuple.Create(address == local ? 0 : 1, (object)new
                        {
                            mac = string.Join(":", mac.Select(b => b.ToString("X2"))),
                            ip = address,
                            broadcast = new IPAddress(broadcast).ToString(),
                            wifi = nic.NetworkInterfaceType == NetworkInterfaceType.Wireless80211
                        }));
                    }
                }
            }
            catch (Exception)
            {
                // No network information: the TV just won't offer to wake the PC.
            }
            return targets.OrderBy(t => t.Item1).Select(t => t.Item2).ToList();
        }
    }
}
