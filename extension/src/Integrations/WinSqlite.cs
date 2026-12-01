using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace PlayniteWebOS.Integrations
{
    /// <summary>
    /// Read-only SQLite queries through winsqlite3.dll, the SQLite that ships with Windows 10+,
    /// so the extension needs no SQLite package. winsqlite3 uses stdcall (Playnite is 32-bit).
    /// </summary>
    internal sealed class WinSqlite : IDisposable
    {
        private const int SQLITE_OK = 0;
        private const int SQLITE_ROW = 100;
        private const int SQLITE_DONE = 101;
        private const int SQLITE_NULL = 5;
        private const int SQLITE_OPEN_READONLY = 0x00000001;
        private static readonly IntPtr SQLITE_TRANSIENT = new IntPtr(-1);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall)]
        private static extern int sqlite3_open_v2(byte[] filename, out IntPtr db, int flags, IntPtr vfs);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall)]
        private static extern int sqlite3_close_v2(IntPtr db);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall)]
        private static extern int sqlite3_busy_timeout(IntPtr db, int ms);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall)]
        private static extern int sqlite3_prepare_v2(IntPtr db, byte[] sql, int bytes, out IntPtr stmt, IntPtr tail);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall)]
        private static extern int sqlite3_bind_text(IntPtr stmt, int index, byte[] value, int bytes, IntPtr destructor);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall)]
        private static extern int sqlite3_step(IntPtr stmt);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall)]
        private static extern int sqlite3_finalize(IntPtr stmt);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall)]
        private static extern int sqlite3_column_count(IntPtr stmt);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall)]
        private static extern int sqlite3_column_type(IntPtr stmt, int column);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall)]
        private static extern long sqlite3_column_int64(IntPtr stmt, int column);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall)]
        private static extern double sqlite3_column_double(IntPtr stmt, int column);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall)]
        private static extern IntPtr sqlite3_column_text(IntPtr stmt, int column);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall)]
        private static extern int sqlite3_column_bytes(IntPtr stmt, int column);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall)]
        private static extern IntPtr sqlite3_errmsg(IntPtr db);

        private IntPtr db;

        public WinSqlite(string path)
        {
            var rc = sqlite3_open_v2(Utf8(path), out db, SQLITE_OPEN_READONLY, IntPtr.Zero);
            if (rc != SQLITE_OK)
            {
                var message = Error();
                Dispose();
                throw new InvalidOperationException("SQLite open failed: " + message);
            }

            sqlite3_busy_timeout(db, 2000); // the owning plugin may be writing
        }

        /// <summary>Runs a query; each row comes back as column values (string, long, double or null).</summary>
        public List<object[]> Query(string sql, params string[] parameters)
        {
            var rows = new List<object[]>();
            if (sqlite3_prepare_v2(db, Utf8(sql), -1, out var stmt, IntPtr.Zero) != SQLITE_OK)
            {
                throw new InvalidOperationException("SQLite prepare failed: " + Error());
            }

            try
            {
                for (var i = 0; i < parameters.Length; i++)
                {
                    var value = Encoding.UTF8.GetBytes(parameters[i] ?? "");
                    sqlite3_bind_text(stmt, i + 1, value, value.Length, SQLITE_TRANSIENT);
                }

                var columns = sqlite3_column_count(stmt);
                int rc;
                while ((rc = sqlite3_step(stmt)) == SQLITE_ROW)
                {
                    var row = new object[columns];
                    for (var c = 0; c < columns; c++)
                    {
                        switch (sqlite3_column_type(stmt, c))
                        {
                            case 1: row[c] = sqlite3_column_int64(stmt, c); break;
                            case 2: row[c] = sqlite3_column_double(stmt, c); break;
                            case SQLITE_NULL: row[c] = null; break;
                            default: row[c] = Text(stmt, c); break;
                        }
                    }

                    rows.Add(row);
                }

                if (rc != SQLITE_DONE)
                {
                    throw new InvalidOperationException("SQLite step failed: " + Error());
                }
            }
            finally
            {
                sqlite3_finalize(stmt);
            }

            return rows;
        }

        private static string Text(IntPtr stmt, int column)
        {
            var pointer = sqlite3_column_text(stmt, column);
            if (pointer == IntPtr.Zero)
            {
                return null;
            }

            var length = sqlite3_column_bytes(stmt, column);
            var bytes = new byte[length];
            Marshal.Copy(pointer, bytes, 0, length);
            return Encoding.UTF8.GetString(bytes);
        }

        private string Error()
        {
            if (db == IntPtr.Zero)
            {
                return "unknown";
            }

            var pointer = sqlite3_errmsg(db);
            return pointer == IntPtr.Zero ? "unknown" : Marshal.PtrToStringAnsi(pointer);
        }

        private static byte[] Utf8(string value)
        {
            // null-terminated UTF-8, as SQLite expects
            var bytes = Encoding.UTF8.GetBytes(value);
            var terminated = new byte[bytes.Length + 1];
            Buffer.BlockCopy(bytes, 0, terminated, 0, bytes.Length);
            return terminated;
        }

        public void Dispose()
        {
            if (db != IntPtr.Zero)
            {
                sqlite3_close_v2(db);
                db = IntPtr.Zero;
            }
        }
    }
}
