# Compact BME280 driver (temperature, humidity, pressure) for MicroPython I2C.
# Forced mode: trigger() starts one measurement, read() fetches the result after
# CONVERSION_MS. The chip sleeps in between. Integer maths from the Bosch datasheet.
import struct

CONVERSION_MS = 20   # worst case for x1 oversampling is ~10 ms; leave margin


class BME280:
    name = "bme280"
    CONVERSION_MS = CONVERSION_MS

    def __init__(self, i2c, addr=0x77):
        self.i2c = i2c
        self.addr = addr
        self._buf = bytearray(8)
        self._cmd = bytearray(1)
        chip = i2c.readfrom_mem(addr, 0xD0, 1)[0]
        if chip != 0x60:
            raise OSError("not a BME280 at 0x%02x (chip id 0x%02x)" % (addr, chip))
        i2c.writeto_mem(addr, 0xE0, b"\xb6")  # soft reset
        import time
        time.sleep_ms(5)
        c1 = i2c.readfrom_mem(addr, 0x88, 26)
        c2 = i2c.readfrom_mem(addr, 0xE1, 7)
        (self.T1, self.T2, self.T3, self.P1, self.P2, self.P3, self.P4, self.P5,
         self.P6, self.P7, self.P8, self.P9) = struct.unpack("<HhhHhhhhhhhh", c1[:24])
        self.H1 = c1[25]
        self.H2 = struct.unpack("<h", c2[0:2])[0]
        self.H3 = c2[2]
        h4 = (c2[3] << 4) | (c2[4] & 0x0F)
        h5 = (c2[5] << 4) | (c2[4] >> 4)
        self.H4 = h4 - 4096 if h4 > 2047 else h4
        self.H5 = h5 - 4096 if h5 > 2047 else h5
        self.H6 = c2[6] - 256 if c2[6] > 127 else c2[6]
        i2c.writeto_mem(addr, 0xF5, b"\x00")  # no filter, no standby (forced mode only)

    def trigger(self):
        # ctrl_hum must be written before ctrl_meas to take effect.
        self._cmd[0] = 0x01          # humidity x1
        self.i2c.writeto_mem(self.addr, 0xF2, self._cmd)
        self._cmd[0] = 0x25          # temperature x1, pressure x1, forced mode
        self.i2c.writeto_mem(self.addr, 0xF4, self._cmd)

    def read(self):
        b = self._buf
        self.i2c.readfrom_mem_into(self.addr, 0xF7, b)
        adc_p = (b[0] << 12) | (b[1] << 4) | (b[2] >> 4)
        adc_t = (b[3] << 12) | (b[4] << 4) | (b[5] >> 4)
        adc_h = (b[6] << 8) | b[7]
        if adc_t == 0x80000:   # measurement skipped / not ready
            return None

        t1 = self.T1
        v1 = (((adc_t >> 3) - (t1 << 1)) * self.T2) >> 11
        d = (adc_t >> 4) - t1
        v2 = (((d * d) >> 12) * self.T3) >> 14
        t_fine = v1 + v2
        temp = ((t_fine * 5 + 128) >> 8) / 100

        out = {"sensor": self.name, "temperature": round(temp, 2)}

        v1 = t_fine - 128000
        v2 = v1 * v1 * self.P6
        v2 += (v1 * self.P5) << 17
        v2 += self.P4 << 35
        v1 = ((v1 * v1 * self.P3) >> 8) + ((v1 * self.P2) << 12)
        v1 = (((1 << 47) + v1) * self.P1) >> 33
        if v1 != 0 and adc_p != 0x80000:
            p = 1048576 - adc_p
            p = (((p << 31) - v2) * 3125) // v1
            v1 = (self.P9 * (p >> 13) * (p >> 13)) >> 25
            v2 = (self.P8 * p) >> 19
            p = ((p + v1 + v2) >> 8) + (self.P7 << 4)
            out["pressure"] = round(p / 25600, 2)   # Q24.8 Pa -> hPa

        if adc_h != 0x8000:
            v = t_fine - 76800
            v = (((((adc_h << 14) - (self.H4 << 20) - (self.H5 * v)) + 16384) >> 15) *
                 (((((((v * self.H6) >> 10) * (((v * self.H3) >> 11) + 32768)) >> 10)
                    + 2097152) * self.H2 + 8192) >> 14))
            v = v - (((((v >> 15) * (v >> 15)) >> 7) * self.H1) >> 4)
            v = 0 if v < 0 else (419430400 if v > 419430400 else v)
            out["humidity"] = round((v >> 12) / 1024, 2)
        return out
